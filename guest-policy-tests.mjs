import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openDatabase, addMember } from "./db.mjs";
import { startServer, baseUrl, cleanup } from "./test-helpers.mjs";

test("games can exclude guests", async t => {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-guest-policy-"));
  let db, server;
  try {
    db = openDatabase(path.join(directory, "club.sqlite"), true);
    const password = "Fictional-guest-policy-12345";
    const guest = addMember(db, { name: "-Guest-", email: "guest@example.test", password });
    const adminId = addMember(db, { name: "QA Admin", email: "admin@example.test", password }, "admin");
    const a = addMember(db, { name: "QA A", email: "a@example.test", password });
    const b = addMember(db, { name: "QA B", email: "b@example.test", password });
    const c = addMember(db, { name: "QA C", email: "c@example.test", password });
    db.prepare("INSERT INTO metadata VALUES('preview','1')").run();
    server = await startServer(db);
    const base = baseUrl(server);
    const req = async (route, method = "GET", body, token) => {
      const response = await fetch(`${base}${route}`, { method,
        headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: response.status, body: await response.json() };
    };
    const login = async email => (await req("/api/login", "POST", { email, password })).body.token;
    const admin = await login("admin@example.test"), tokenA = await login("a@example.test");
    const created = await req("/api/games", "POST", { name: "Open", date: "2026-11-02", time: "11:30", guestsAllowed: true }, admin);
    assert.equal(created.status, 201);
    const open = created.body.id;
    assert.equal((await req("/api/games", "POST", { name: "Bad", date: "2026-11-03", time: "11:30", guestsAllowed: "no" }, admin)).status, 400);

    await t.test("guests are allowed by default and the flag is reported", async () => {
      const calendar = (await req("/api/calendar?month=2026-11", "GET", undefined, admin)).body;
      assert.equal(calendar.games.find(g => g.id === open).guests_allowed, true);
      assert.equal(calendar.upcomingGames.find(g => g.gameId === open).guestsAllowed, true);
      assert.equal((await req(`/api/games/${open}/entry`, "POST", { partnerId: guest }, tokenA)).status, 200);
    });

    await t.test("clearing Guests allowed keeps every pairing, including guests", async () => {
      assert.equal((await req(`/api/games/${open}/entry`, "POST", { partnerId: b }, await login("c@example.test"))).status, 200);
      const plan = (await req(`/api/games/${open}/manage`, "GET", undefined, admin)).body;
      assert.equal(plan.guestPairCount, 1);
      const entries = () => db.prepare("SELECT member_id,partner_id FROM entries WHERE game_id=? ORDER BY member_id").all(open).map(r => ({ ...r }));
      const before = entries();
      assert.equal(before.length, 3);
      const patch = await req(`/api/games/${open}/manage`, "PATCH", { name: "Open", date: "2026-11-02", time: "11:30", guestsAllowed: false, revision: plan.revision }, admin);
      assert.equal(patch.status, 200);
      const rows = entries();
      assert.deepEqual(rows.map(r => ({ ...r })), before);
      assert.equal((await req(`/api/games/${open}/manage`, "GET", undefined, admin)).body.guestPairCount, 1);
      // A named guest account counts as a guest pairing too.
      db.prepare("INSERT INTO guest_accounts(member_id,invited_by,created_at) VALUES(?,?,?)").run(c, b, new Date().toISOString());
      assert.equal((await req(`/api/games/${open}/manage`, "GET", undefined, admin)).body.guestPairCount, 2);
      db.prepare("DELETE FROM guest_accounts WHERE member_id=?").run(c);
      const calendar = (await req("/api/calendar?month=2026-11", "GET", undefined, admin)).body;
      assert.equal(calendar.games.find(g => g.id === open).guests_allowed, false);
    });

    await t.test("registering with a guest is refused while guests are excluded, then works again", async () => {
      assert.equal((await req(`/api/games/${open}/entry`, "DELETE", {}, tokenA)).status, 200);
      const refused = await req(`/api/games/${open}/entry`, "POST", { partnerId: guest }, tokenA);
      assert.equal(refused.status, 409);
      assert.match(refused.body.error, /does not admit guests/);
      const plan = (await req(`/api/games/${open}/manage`, "GET", undefined, admin)).body;
      assert.equal((await req(`/api/games/${open}/manage`, "PATCH", { name: "Open", date: "2026-11-02", time: "11:30", guestsAllowed: true, revision: plan.revision }, admin)).status, 200);
      assert.equal((await req(`/api/games/${open}/entry`, "POST", { partnerId: guest }, tokenA)).status, 200);
    });

    await t.test("an administrator acting for a member may register a guest even when guests are excluded", async () => {
      const id = (await req("/api/games", "POST", { name: "Strict", date: "2026-12-21", time: "11:30", guestsAllowed: false }, admin)).body.id;
      assert.equal((await req(`/api/games/${id}/entry`, "POST", { partnerId: guest }, tokenA)).status, 409);
      const revision = (await req(`/api/games/${id}/manage`, "GET", undefined, admin)).body.revision;
      const done = await req(`/api/games/${id}/entry`, "POST", { memberId: c, partnerId: guest, confirm: true, revision }, admin);
      assert.equal(done.status, 200, JSON.stringify(done.body));
      assert.equal(db.prepare("SELECT partner_id FROM entries WHERE game_id=? AND member_id=?").get(id, c).partner_id, guest);
      const plan = (await req(`/api/games/${id}/manage`, "GET", undefined, admin)).body;
      assert.equal((await req(`/api/games/${id}/manage`, "DELETE", { revision: plan.revision, confirm: true }, admin)).status, 200);
    });

    await t.test("a game created without guests, and deleting a game clears its flag", async () => {
      const made = await req("/api/games", "POST", { name: "Closed", date: "2026-11-09", time: "11:30", guestsAllowed: false }, admin);
      assert.equal(made.body.guestsAllowed, false);
      assert.equal((await req(`/api/games/${made.body.id}/entry`, "POST", { partnerId: guest }, tokenA)).status, 409);
      const plan = (await req(`/api/games/${made.body.id}/manage`, "GET", undefined, admin)).body;
      assert.equal((await req(`/api/games/${made.body.id}/manage`, "DELETE", { revision: plan.revision, confirm: true }, admin)).status, 200);
      assert.equal(db.prepare("SELECT count(*) AS n FROM metadata WHERE key LIKE 'no-guests:%'").get().n, 0);
    });
  } finally { await cleanup({ server, db, directory }); }
});

test("games can be marked Online, off by default", async t => {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-online-"));
  let db, server;
  try {
    db = openDatabase(path.join(directory, "club.sqlite"), true);
    const password = "Fictional-online-tests-12345";
    addMember(db, { name: "QA Admin", email: "admin@example.test", password }, "admin");
    db.prepare("INSERT INTO metadata VALUES('preview','1')").run();
    server = await startServer(db);
    const base = baseUrl(server);
    const req = async (route, method = "GET", body, token) => {
      const response = await fetch(`${base}${route}`, { method,
        headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: response.status, body: await response.json() };
    };
    const admin = (await req("/api/login", "POST", { email: "admin@example.test", password })).body.token;
    const plain = (await req("/api/games", "POST", { name: "Plain", date: "2026-11-02", time: "11:30" }, admin)).body;
    const online = (await req("/api/games", "POST", { name: "Web", date: "2026-11-09", time: "11:30", gameType: "stac", online: true }, admin)).body;
    assert.equal(plain.online, false); assert.equal(online.online, true);
    assert.equal((await req("/api/games", "POST", { name: "Bad", date: "2026-11-16", time: "11:30", online: "yes" }, admin)).status, 400);
    const flags = async () => {
      const c = (await req("/api/calendar?month=2026-11", "GET", undefined, admin)).body;
      return [c.games.map(g => g.online), c.upcomingGames.map(g => g.online)];
    };
    assert.deepEqual(await flags(), [[false, true], [false, true]]);
    const plan = (await req(`/api/games/${plain.id}/manage`, "GET", undefined, admin)).body;
    assert.equal(plan.game.online, false);
    const saved = await req(`/api/games/${plain.id}/manage`, "PATCH", { name: "Plain", date: "2026-11-02", time: "11:30", online: true, revision: plan.revision }, admin);
    assert.equal(saved.status, 200); assert.equal(saved.body.online, true);
    assert.deepEqual(await flags(), [[true, true], [true, true]]);
    const again = (await req(`/api/games/${plain.id}/manage`, "GET", undefined, admin)).body;
    assert.equal((await req(`/api/games/${plain.id}/manage`, "PATCH", { name: "Plain", date: "2026-11-02", time: "11:30", online: false, revision: again.revision }, admin)).status, 200);
    assert.deepEqual(await flags(), [[false, true], [false, true]]);
    const last = (await req(`/api/games/${online.id}/manage`, "GET", undefined, admin)).body;
    assert.equal((await req(`/api/games/${online.id}/manage`, "DELETE", { revision: last.revision, confirm: true }, admin)).status, 200);
    assert.equal(db.prepare("SELECT count(*) AS n FROM metadata WHERE key LIKE 'online:%'").get().n, 0);
  } finally { await cleanup({ server, db, directory }); }
});
