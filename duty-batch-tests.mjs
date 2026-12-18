import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { once } from "node:events";
import { openDatabase, addMember } from "./db.mjs";
import { createApp } from "./server.mjs";

test("Standby and Director on several dates", async t => {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-duty-batch-"));
  let db, server;
  try {
    db = openDatabase(path.join(directory, "club.sqlite"), true);
    const password = "Fictional-duty-batch-12345";
    for (const name of ["-Guest-", "-Standby-", "-Director-", "-Unavailable-"]) addMember(db, { name, email: `${name.replace(/-/g, "").toLowerCase()}@example.test`, password });
    addMember(db, { name: "QA Admin", email: "admin@example.test", password }, "admin");
    addMember(db, { name: "QA Member", email: "member@example.test", password });
    addMember(db, { name: "QA Other", email: "other@example.test", password });
    addMember(db, { name: "QA Partner", email: "partner@example.test", password });
    db.prepare("INSERT INTO metadata VALUES('preview','1')").run();
    const id = name => db.prepare("SELECT id FROM members WHERE name=?").get(name).id;
    const standby = id("-Standby-"), director = id("-Director-"), me = id("QA Member"), other = id("QA Other"), partner = id("QA Partner");
    const addGame = (date) => Number(db.prepare("INSERT INTO games(date,time,name,event_type) VALUES(?,'11:30','','pairs')").run(date).lastInsertRowid);
    const past = addGame("2026-10-20"), g1 = addGame("2026-10-26"), g2 = addGame("2026-11-02"), g3 = addGame("2026-11-09");
    server = createApp({ db, preview: true, previewToday: "2026-10-24" });
    server.listen(0, "127.0.0.1"); await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    const login = async email => (await (await fetch(`${base}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) })).json()).token;
    const tokens = { admin: await login("admin@example.test"), member: await login("member@example.test") };
    const post = async (token, body) => {
      const r = await fetch(`${base}/api/duty-batch`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
      return { status: r.status, body: await r.json() };
    };
    const holders = (game, duty) => db.prepare("SELECT member_id FROM entries WHERE game_id=? AND partner_id=? ORDER BY member_id").all(game, duty).map(r => r.member_id);

    await t.test("requests are validated and need sign-in", async () => {
      assert.equal((await post(null, { dutyId: standby, action: "add", gameIds: [g1] })).status, 401);
      assert.equal((await post(tokens.member, { dutyId: me, action: "add", gameIds: [g1] })).status, 400);
      assert.equal((await post(tokens.member, { dutyId: standby, action: "toggle", gameIds: [g1] })).status, 400);
      assert.equal((await post(tokens.member, { dutyId: standby, action: "add", gameIds: [] })).status, 400);
      assert.equal((await post(tokens.member, { dutyId: standby, action: "add", gameIds: ["x"] })).status, 400);
    });
    await t.test("a member signs themselves up for several dates, skipping past dates", async () => {
      const r = await post(tokens.member, { dutyId: standby, action: "add", gameIds: [past, g1, g2, g3] });
      assert.equal(r.status, 200); assert.equal(r.body.done, 3);
      assert.deepEqual(r.body.results.map(x => x.status), ["skipped", "done", "done", "done"]);
      assert.match(r.body.results[0].reason, /passed/);
      assert.deepEqual([g1, g2, g3].map(g => holders(g, standby)), [[me], [me], [me]]);
      const again = await post(tokens.member, { dutyId: standby, action: "add", gameIds: [g1] });
      assert.equal(again.body.done, 0); assert.match(again.body.results[0].reason, /Already on standby/);
    });
    await t.test("a member cannot act for someone else or use Director", async () => {
      assert.equal((await post(tokens.member, { dutyId: standby, action: "add", gameIds: [g1], memberId: other })).status, 403);
      assert.equal((await post(tokens.member, { dutyId: director, action: "add", gameIds: [g1] })).status, 403);
      assert.equal((await post(tokens.member, { dutyId: director, action: "remove", gameIds: [g1] })).status, 403);
    });
    await t.test("dates with a partner are skipped, the rest still change", async () => {
      db.prepare("INSERT INTO entries(game_id,member_id,partner_id) VALUES(?,?,?),(?,?,?)").run(g2, other, partner, g2, partner, other);
      const r = await post(tokens.admin, { dutyId: standby, action: "add", gameIds: [g1, g2, g3], memberId: other });
      assert.deepEqual(r.body.results.map(x => x.status), ["done", "skipped", "done"]);
      assert.match(r.body.results[1].reason, /already registered/);
      assert.deepEqual([holders(g1, standby), holders(g2, standby)], [[me, other].sort((a, b) => a - b), [me]]);
      assert.equal(db.prepare("SELECT partner_id FROM entries WHERE game_id=? AND member_id=?").get(g2, other).partner_id, partner);
      assert.equal(db.prepare("SELECT count(*) n FROM registration_audit WHERE target_id=? AND action='register'").get(other).n, 2);
    });
    await t.test("removing takes the member off only the chosen dates", async () => {
      const r = await post(tokens.member, { dutyId: standby, action: "remove", gameIds: [g1, g2, past] });
      assert.deepEqual(r.body.results.map(x => x.status), ["done", "done", "skipped"]);
      assert.deepEqual([holders(g1, standby), holders(g2, standby), holders(g3, standby)], [[other], [], [me, other].sort((a, b) => a - b)]);
      const none = await post(tokens.member, { dutyId: standby, action: "remove", gameIds: [g1] });
      assert.match(none.body.results[0].reason, /not on standby/);
    });
    await t.test("administrators assign directors; existing ones are kept unless replacing", async () => {
      assert.equal((await post(tokens.admin, { dutyId: director, action: "add", gameIds: [g1, g2], memberId: me })).body.done, 2);
      const kept = await post(tokens.admin, { dutyId: director, action: "add", gameIds: [g1, g3], memberId: partner });
      assert.deepEqual(kept.body.results.map(x => x.status), ["skipped", "done"]);
      assert.match(kept.body.results[0].reason, /Already has a director \(QA Member\)/);
      const replaced = await post(tokens.admin, { dutyId: director, action: "add", gameIds: [g1, g2], memberId: partner, replace: true });
      assert.deepEqual(replaced.body.results.map(x => x.status), ["done", "skipped"]);
      assert.match(replaced.body.results[1].reason, /already registered/);
      assert.deepEqual([g1, g2, g3].map(g => holders(g, director)), [[partner], [me], [partner]]);
      const cleared = await post(tokens.admin, { dutyId: director, action: "remove", gameIds: [g1, g2, g3] });
      assert.equal(cleared.body.done, 3);
      assert.deepEqual([g1, g2, g3].map(g => holders(g, director)), [[], [], []]);
      assert.equal((await post(tokens.admin, { dutyId: director, action: "remove", gameIds: [g1] })).body.results[0].status, "skipped");
    });
    await t.test("inactive or placeholder targets are refused", async () => {
      assert.equal((await post(tokens.admin, { dutyId: standby, action: "add", gameIds: [g1], memberId: id("-Guest-") })).status, 409);
      assert.equal((await post(tokens.admin, { dutyId: standby, action: "add", gameIds: [g1], memberId: 999999 })).status, 409);
    });
  } finally {
    await new Promise(r => server ? server.close(r) : r()); db?.close(); rmSync(directory, { recursive: true, force: true });
  }
});
