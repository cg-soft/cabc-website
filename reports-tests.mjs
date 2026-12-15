import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { once } from "node:events";
import { execFileSync } from "node:child_process";
import { openDatabase, addMember } from "./db.mjs";
import { createApp } from "./server.mjs";
import { reportDays } from "./reports.mjs";

test("administrator reports", async t => {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-reports-"));
  const file = path.join(directory, "club.sqlite");
  let db, server;
  try {
    db = openDatabase(file, true);
    const password = "Fictional-reports-tests-12345";
    addMember(db, { name: "-Guest-", email: "guest@example.test", password });
    const adminId = addMember(db, { name: "QA Admin", email: "admin@example.test", password }, "admin");
    const a = addMember(db, { name: "QA A", email: "a@example.test", password });
    const b = addMember(db, { name: "QA B", email: "b@example.test", password });
    const quiet = addMember(db, { name: "QA Quiet", email: "quiet@example.test", password });
    const gone = addMember(db, { name: "QA Gone", email: "gone@example.test", password });
    db.prepare("UPDATE members SET active=0 WHERE id=?").run(gone);
    db.prepare("INSERT INTO metadata VALUES('preview','1')").run();
    for (const [id, date] of [[1, "2026-10-12"], [2, "2026-10-19"], [3, "2026-11-02"]]) {
      db.prepare("INSERT INTO games(id,date,time) VALUES(?,?,'11:30')").run(id, date);
      db.prepare("INSERT INTO entries VALUES(?,?,?),(?,?,?)").run(id, a, b, id, b, a);
    }
    server = createApp({ db, preview: true, previewToday: "2026-10-24" });
    server.listen(0, "127.0.0.1"); await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    const req = async (route, token) => {
      const response = await fetch(`${base}${route}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      return { status: response.status, body: await response.json() };
    };
    const login = async email => (await (await fetch(`${base}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) })).json()).token;
    const admin = await login("admin@example.test"), member = await login("a@example.test");

    await t.test("only administrators can read reports", async () => {
      assert.equal((await req("/api/reports")).status, 401);
      assert.equal((await req("/api/reports", member)).status, 403);
      assert.equal((await req("/api/reports?days=0", admin)).status, 400);
      assert.equal((await req("/api/reports?days=abc", admin)).status, 400);
    });

    await t.test("pair frequency counts past and upcoming games together", async () => {
      const { body } = await req("/api/reports", admin);
      assert.equal(body.pairFrequency.games, 3);
      assert.deepEqual(body.pairFrequency.pairs.map(p => ({ ...p })), [{ label: "QA A & QA B", played: 2, upcoming: 1, last: "2026-10-19" }]);
    });

    await t.test("sign-ins list the period and never-signed-in lists active members without any", async () => {
      const { body } = await req("/api/reports?days=7", admin);
      assert.equal(body.logins.days, 7);
      assert.deepEqual(body.logins.rows.map(r => r.email).sort(), ["a@example.test", "admin@example.test"]);
      assert.equal(body.logins.distinct, 2);
      assert.deepEqual(body.neverLoggedIn.members.map(m => m.email), ["b@example.test", "quiet@example.test"]);
      assert.ok(body.neverLoggedIn.recordedSince);
      db.prepare("UPDATE login_history SET created_at='2020-01-01T00:00:00.000Z' WHERE member_email='a@example.test'").run();
      assert.deepEqual((await req("/api/reports?days=7", admin)).body.logins.rows.map(r => r.email), ["admin@example.test"]);
      assert.equal((await req("/api/reports?days=99999", admin)).body.logins.rows.length, 2);
    });

    await t.test("recent administrator changes are listed newest first", async () => {
      assert.deepEqual((await req("/api/reports", admin)).body.roleChanges, []);
      const put = (at, action, actor, target) => db.prepare("INSERT INTO metadata VALUES(?,?)").run(`role-audit:${at}:1:aa`, JSON.stringify({ at, action, actor, target }));
      put("2026-10-01T10:00:00.000Z", "promoted", "QA Admin", "QA A"); put("2026-10-02T10:00:00.000Z", "demoted", "command line", "QA A");
      assert.deepEqual((await req("/api/reports", admin)).body.roleChanges.map(r => [r.action, r.actor, r.target]), [["demoted", "command line", "QA A"], ["promoted", "QA Admin", "QA A"]]);
    });

    await t.test("acting-for activity merges profile edits and scheduling changes", async () => {
      assert.deepEqual((await req("/api/reports", admin)).body.actingActivity, []);
      db.prepare("INSERT INTO profile_audit(created_at,actor_id,actor_name,target_id,target_name,action,detail) VALUES('2026-10-01T10:00:00.000Z',?,?,?,?,'contact-details','phone')").run(adminId, "QA Admin", a, "QA A");
      db.prepare("INSERT INTO registration_audit(created_at,actor_id,actor_name,target_id,target_name,game_id,game_date,action,before_json,after_json) VALUES('2026-10-02T10:00:00.000Z',?,?,?,?,1,'2026-10-12','register','[]','[]')").run(adminId, "QA Admin", b, "QA B");
      const rows = (await req("/api/reports", admin)).body.actingActivity;
      assert.deepEqual(rows.map(r => [r.kind, r.action, r.target, r.detail]), [["Scheduling", "register", "QA B", "2026-10-12"], ["Profile", "contact-details", "QA A", "phone"]]);
      assert.equal((await req("/api/reports", member)).status, 403);
    });

    await t.test("days are validated and manage.mjs never-logged-in prints the same list", () => {
      assert.equal(reportDays(null), 30); assert.equal(reportDays("45"), 45);
      for (const bad of ["0", "-1", "1.5", "x", "100000"]) assert.equal(reportDays(bad), null);
      const out = execFileSync(process.execPath, ["manage.mjs", "never-logged-in"], { env: { ...process.env, DB_PATH: file }, encoding: "utf8" });
      assert.match(out, /never signed in: 2/);
      assert.match(out, /QA B <b@example\.test>/);
      assert.doesNotMatch(out, /QA Gone|Guest/);
    });
  } finally { server?.close(); db?.close(); rmSync(directory, { recursive: true, force: true }); }
});
