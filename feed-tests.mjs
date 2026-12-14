import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { once } from "node:events";
import { openDatabase, addMember } from "./db.mjs";
import { createApp } from "./server.mjs";

test("private calendar subscription link", async t => {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-feed-"));
  let db, server;
  try {
    db = openDatabase(path.join(directory, "club.sqlite"), true);
    const password = "Fictional-feed-tests-12345";
    const admin = addMember(db, { name: "QA Admin", email: "admin@example.test", password }, "admin");
    const a = addMember(db, { name: "QA A", email: "a@example.test", password });
    const b = addMember(db, { name: "QA B", email: "b@example.test", password });
    const unavailable = addMember(db, { name: "-Unavailable-", email: "u@example.test", password });
    db.prepare("INSERT INTO metadata VALUES('preview','1')").run();
    const game = db.prepare("INSERT INTO games(id,date,time,name) VALUES(?,?,'11:30',?)");
    game.run(1, "2026-09-01", "Too old"); game.run(2, "2026-10-05", "Recent past"); game.run(3, "2026-10-30", "Upcoming"); game.run(4, "2026-10-31", "Away");
    const entry = db.prepare("INSERT INTO entries VALUES(?,?,?)");
    entry.run(1, a, b); entry.run(2, a, b); entry.run(3, a, b); entry.run(3, b, a); entry.run(4, a, unavailable);
    server = createApp({ db, preview: true, previewToday: "2026-10-24" });
    server.listen(0, "127.0.0.1"); await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    const call = async (route, method = "GET", token, body) => {
      const response = await fetch(base + route, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const type = response.headers.get("content-type") || "";
      return { status: response.status, body: type.includes("json") ? await response.json() : await response.text() };
    };
    const login = async email => (await call("/api/login", "POST", null, { email, password })).body.token;
    const tokenA = await login("a@example.test"), tokenB = await login("b@example.test");
    let link, bLink;
    const unfold = text => text.replace(/\r\n[ \t]/g, "");

    await t.test("creating a link needs sign-in; the secret is never stored", async () => {
      assert.equal((await call("/api/calendar/feed", "POST", null, {})).status, 401);
      assert.deepEqual((await call("/api/calendar/feed", "GET", tokenA)).body, { active: false });
      const made = await call("/api/calendar/feed", "POST", tokenA, {});
      assert.equal(made.status, 200);
      assert.match(made.body.path, /^\/api\/calendar\/feed\/[a-f0-9]{64}\.ics$/);
      const secret = /feed\/([a-f0-9]{64})/.exec(made.body.path)[1];
      assert.doesNotMatch(JSON.stringify(db.prepare("SELECT * FROM metadata").all()), new RegExp(secret));
      assert.deepEqual((await call("/api/calendar/feed", "GET", tokenA)).body, { active: true });
      link = made.body.path;
    });

    await t.test("the link works without signing in and lists the past 30 days onward", async () => {
      const feed = await call(link);
      assert.equal(feed.status, 200);
      const text = unfold(feed.body);
      assert.match(text, /REFRESH-INTERVAL;VALUE=DURATION:PT6H/);
      assert.ok(!text.includes("UID:cabc-game-1-"), "older than 30 days is left out");
      assert.ok(text.includes("UID:cabc-game-2-") && text.includes("UID:cabc-game-3-"));
      assert.ok(!text.includes("UID:cabc-game-4-"), "Unavailable is left out");
      assert.match(text, /SUMMARY:CABC with QA B\r\n/);
    });

    await t.test("an unknown secret is a plain 404", async () => {
      assert.equal((await call(`/api/calendar/feed/${"0".repeat(64)}.ics`)).status, 404);
      assert.notEqual((await call("/api/calendar/feed/short.ics")).status, 200);
    });

    await t.test("a new link replaces the old one; stopping sharing ends it", async () => {
      const second = await call("/api/calendar/feed", "POST", tokenA, {});
      assert.notEqual(second.body.path, link);
      assert.equal((await call(link)).status, 404);
      assert.equal((await call(second.body.path)).status, 200);
      assert.equal(db.prepare("SELECT count(*) n FROM metadata WHERE key LIKE 'feed%'").get().n, 2);
      assert.equal((await call("/api/calendar/feed", "DELETE", tokenA, {})).status, 200);
      assert.equal((await call(second.body.path)).status, 404);
      assert.equal(db.prepare("SELECT count(*) n FROM metadata WHERE key LIKE 'feed%'").get().n, 0);
    });

    await t.test("each member's link shows only that member's games", async () => {
      const link = (await call("/api/calendar/feed", "POST", tokenB, {})).body.path;
      const text = unfold((await call(link)).body);
      assert.ok(text.includes("UID:cabc-game-3-") && !text.includes("UID:cabc-game-2-"));
      assert.match(text, /SUMMARY:CABC with QA A\r\n/);
      bLink = link;
    });

    await t.test("changing the password revokes the link", async () => {
      const response = await call("/api/password", "POST", tokenB, { currentPassword: password, newPassword: "Fictional-feed-tests-67890", confirmPassword: "Fictional-feed-tests-67890" });
      assert.equal(response.status, 200, JSON.stringify(response.body));
      assert.equal((await call(bLink)).status, 404);
    });

    await t.test("deactivating a member ends the link", async () => {
      const adminToken = await login("admin@example.test");
      const link = (await call("/api/calendar/feed", "POST", tokenA, {})).body.path;
      assert.equal((await call(link)).status, 200);
      db.prepare("UPDATE members SET active=0 WHERE id=?").run(a);
      assert.equal((await call(link)).status, 404);
      assert.ok(adminToken && admin);
    });
  } finally { server?.close(); db?.close(); rmSync(directory, { recursive: true, force: true }); }
});
