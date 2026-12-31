import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openDatabase, addMember } from "./db.mjs";
import { processQueue } from "./notifications.mjs";
import { startServer, baseUrl, cleanup } from "./test-helpers.mjs";

test("guest accounts", async t => {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-guests-"));
  let db, server;
  try {
    db = openDatabase(path.join(directory, "club.sqlite"), true);
    const password = "Fictional-guests-tests-12345";
    addMember(db, { name: "-Guest-", email: "wild@example.test", password });
    const adminId = addMember(db, { name: "QA Admin", email: "admin@example.test", password }, "admin");
    const ann = addMember(db, { name: "QA Ann", email: "ann@example.test", password });
    const bob = addMember(db, { name: "QA Bob", email: "bob@example.test", password });
    for (const [id, date] of [[1, "2026-10-20"], [2, "2026-10-26"], [3, "2026-10-27"], [4, "2026-10-28"]]) db.prepare("INSERT INTO games(id,date,time) VALUES(?,?,'11:30')").run(id, date);
    db.prepare("INSERT INTO metadata VALUES('no-guests:3','1')").run();
    db.prepare("INSERT INTO metadata VALUES('preview','1')").run();
    server = await startServer(db);
    const base = baseUrl(server);
    const call = async (method, route, token, body) => {
      const r = await fetch(`${base}/api${route}`, { method, headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
      return { status: r.status, body: await r.json().catch(() => ({})) };
    };
    const login = async (email, pw = password) => (await call("POST", "/login", null, { email, password: pw })).body.token;
    const admin = await login("admin@example.test"), annT = await login("ann@example.test"), bobT = await login("bob@example.test");
    const tokenFor = email => JSON.parse(db.prepare("SELECT payload_json FROM notification_outbox WHERE email=? AND payload_json LIKE '%guest-invite%' ORDER BY created_at DESC,rowid DESC").get(email).payload_json).token;
    let guestId, guestT;
    await t.test("a member invites a guest, who is paired on the valid dates only", async () => {
      assert.equal((await call("POST", "/guests", annT, { name: "G", email: "gus@example.test" })).status, 400);
      const r = await call("POST", "/guests", annT, { name: "Gus Guest", email: "gus@example.test", gameIds: [1, 2, 3, 99] });
      assert.equal(r.status, 200);
      guestId = r.body.guest.id;
      assert.deepEqual(r.body.invited.map(d => d.gameId), [2]);
      assert.equal(r.body.skipped.length, 3);
      assert.equal(db.prepare("SELECT partner_id FROM entries WHERE game_id=2 AND member_id=?").get(ann).partner_id, guestId);
      assert.equal(db.prepare("SELECT partner_id FROM entries WHERE game_id=2 AND member_id=?").get(guestId).partner_id, ann);
      assert.equal((await call("POST", "/guests", annT, { name: "Bob Again", email: "bob@example.test" })).status, 409, "a member's address is not invitable");
      assert.equal((await call("POST", "/guests", annT, { name: "Gus", email: "gus@example.test", gameIds: [2] })).body.skipped[0].reason.includes("already have a partner"), true);
      assert.equal(db.prepare("SELECT count(*) AS n FROM notification_outbox WHERE member_id=?").get(guestId).n, 2, "only invitations, no date notices, until the guest registers");
    });
    await t.test("the invitation mail carries a single-use link that registers the guest", async () => {
      const sent = [];
      db.prepare("DELETE FROM metadata WHERE key='preview'").run();   // the mail worker refuses preview databases
      await processQueue(db, { transport: { async sendMail(m) { sent.push(m); } }, site: "https://cabc.test" });
      db.prepare("INSERT INTO metadata VALUES('preview','1')").run();
      const mail = sent.find(m => m.to === "gus@example.test");
      assert.ok(mail && /https:\/\/cabc\.test\/#welcome\/[\w-]+/.test(mail.text), "link in the mail");
      assert.equal(db.prepare("SELECT payload_json FROM notification_outbox WHERE email='gus@example.test'").all().some(r => r.payload_json.includes('"token":"')), false, "tokens are wiped after sending");
      assert.equal((await call("GET", "/guest-invite?token=nonsense")).status >= 400, true);
      const token = mail.text.match(/#welcome\/([\w-]+)/)[1];
      assert.equal((await call("GET", `/guest-invite?token=${token}`)).body.email, "gus@example.test");
      assert.equal((await call("POST", "/guest-invite", null, { token, name: "Gus Guest", password: "short" })).status, 400);
      const ok = await call("POST", "/guest-invite", null, { token, name: "Gus Guest", password: "Another-fictional-pw-1", cellPhone: "555-0100" });
      assert.equal(ok.status, 200); assert.equal(ok.body.member.role, "guest");
      assert.equal((await call("POST", "/guest-invite", null, { token, name: "Gus Guest", password: "Another-fictional-pw-2" })).status >= 400, true, "single use");
      guestT = await login("gus@example.test", "Another-fictional-pw-1");
      assert.ok(guestT);
    });
    await t.test("a guest sees only their dates and can use little else", async () => {
      const dates = await call("GET", "/guest/dates", guestT);
      assert.deepEqual(dates.body.dates.map(d => [d.gameId, d.partner]), [[2, "QA Ann"]]);
      for (const [m, r] of [["GET", "/calendar"], ["GET", "/roster"], ["GET", "/documents"], ["POST", "/games/4/entry"], ["GET", "/guests"], ["POST", "/guests"]])
        assert.equal((await call(m, r, guestT, m === "POST" ? {} : undefined)).status, 403, `${m} ${r}`);
      assert.equal((await call("GET", "/profile", guestT)).status, 200);
    });
    await t.test("the roster lists a registered guest, marked as one", async () => {
      const roster = await call("GET", "/roster", annT);
      const gus = roster.body.members.find(m => m.name === "Gus Guest");
      assert.equal(gus.guest, true);
      assert.equal(roster.body.members.filter(m => m.guest).length, 1);
      assert.equal(roster.body.members.find(m => m.name === "QA Ann").guest, false);
      db.prepare("UPDATE guest_accounts SET activated_at=NULL WHERE member_id=?").run(guestId);
      assert.equal((await call("GET", "/roster", annT)).body.members.some(m => m.name === "Gus Guest"), false, "invited but not registered");
      db.prepare("UPDATE guest_accounts SET activated_at=? WHERE member_id=?").run(new Date().toISOString(), guestId);
      assert.equal((await call("GET", "/calendar", annT)).body.members.find(m => m.id === guestId).guest, true);
    });
    await t.test("convention cards: a guest partners on and can delete a card but cannot create one", async () => {
      assert.equal((await call("POST", "/convention-cards", guestT, { editorIds: [ann] })).status, 403);
      const made = await call("POST", "/convention-cards", annT, { editorIds: [guestId] });
      assert.equal(made.status, 201);
      const list = await call("GET", "/convention-cards", guestT);
      assert.deepEqual(list.body.cards.map(c => c.role), ["editor"]);
      assert.equal((await call("PUT", `/convention-cards/${made.body.card.id}`, guestT, { version: 1, cardData: { a: 1 } })).status, 200);
      const other = await call("POST", "/convention-cards", bobT, { editorIds: [ann] });
      assert.equal((await call("GET", `/convention-cards/${other.body.card.id}`, guestT)).status, 404);
      assert.equal((await call("DELETE", `/convention-cards/${other.body.card.id}`, guestT, {})).status, 403);
      assert.equal((await call("DELETE", `/convention-cards/${made.body.card.id}`, guestT, {})).status, 200);
      assert.equal(db.prepare("SELECT count(*) AS n FROM notification_outbox WHERE member_id=? AND payload_json LIKE '%card-deleted%'").get(ann).n, 1);
      const partners = await call("GET", "/convention-cards/partners", annT);
      assert.ok(partners.body.members.some(m => m.name === "QA Bob") && partners.body.members.some(m => m.name === "Gus Guest"));
      assert.equal(partners.body.members.some(m => m.name === "-Guest-"), false);
    });
    await t.test("a guest cancelling leaves the inviter without a partner and notified", async () => {
      assert.equal((await call("DELETE", "/games/2/entry", guestT, {})).status, 200);
      assert.equal(db.prepare("SELECT partner_id FROM entries WHERE game_id=2 AND member_id=?").get(ann).partner_id, null);
      assert.ok(db.prepare("SELECT count(*) AS n FROM notification_outbox WHERE member_id=? AND payload_json NOT LIKE '%guest-invite%' AND payload_json NOT LIKE '%card-%'").get(ann).n >= 1, "the inviter is told");
      assert.deepEqual((await call("GET", "/guest/dates", guestT)).body.dates, []);
    });
    await t.test("only an administrator makes a guest a member", async () => {
      assert.equal((await call("POST", `/guests/${guestId}/promote`, annT, { confirm: true })).status, 403);
      assert.equal((await call("POST", `/guests/${guestId}/promote`, admin, {})).status, 400);
      assert.equal((await call("POST", `/guests/${guestId}/promote`, admin, { confirm: true })).status, 200);
      assert.equal(db.prepare("SELECT count(*) AS n FROM guest_accounts WHERE member_id=?").get(guestId).n, 0);
      assert.equal((await call("GET", "/roster", await login("gus@example.test", "Another-fictional-pw-1"))).status, 200);
    });
    await t.test("a guest promoted before registering is emailed a link to finish", async () => {
      const made = await call("POST", "/guests", annT, { name: "Uma Unregistered", email: "uma@example.test" });
      const id = made.body.guest.id, first = tokenFor("uma@example.test");
      const r = await call("POST", `/guests/${id}/promote`, admin, { confirm: true });
      assert.deepEqual([r.status, r.body.pending], [200, true]);
      assert.equal(db.prepare("SELECT count(*) AS n FROM guest_accounts WHERE member_id=?").get(id).n, 0);
      const link = tokenFor("uma@example.test");
      assert.notEqual(link, first);
      assert.equal((await call("GET", `/guest-invite?token=${first}`)).status, 410, "the guest link stops working");
      assert.equal((await call("GET", `/guest-invite?token=${link}`)).body.member, true);
      const listed = async token => (await call("GET", "/guests", token)).body.guests.find(g => g.id === id);
      assert.equal((await listed(admin)).member, true);
      assert.equal(await listed(annT), undefined);
      assert.equal((await call("POST", `/guests/${id}/resend`, annT, {})).status, 404);
      assert.equal((await call("POST", `/guests/${id}/resend`, admin, {})).status, 200);
      const done = await call("POST", "/guest-invite", null, { token: tokenFor("uma@example.test"), name: "Uma Unregistered", password: "Another-fictional-pw-2" });
      assert.equal(done.status, 200);
      assert.equal((await call("GET", "/roster", await login("uma@example.test", "Another-fictional-pw-2"))).status, 200);
      assert.equal(await listed(admin), undefined);
    });
    await t.test("a date held by the Guest placeholder is taken over by the named guest", async () => {
      const wild = db.prepare("SELECT id FROM members WHERE name='-Guest-'").get().id, standby = addMember(db, { name: "-Standby-", email: "standby@example.test", password });
      db.prepare("INSERT INTO entries(game_id,member_id,partner_id) VALUES(4,?,?)").run(bob, wild);
      db.prepare("INSERT INTO entries(game_id,member_id,partner_id) VALUES(2,?,?)").run(bob, standby);
      const r = await call("POST", "/guests", bobT, { name: "Hal Guest", email: "hal@example.test", gameIds: [4, 2] });
      assert.deepEqual(r.body.invited.map(d => d.gameId), [4]);
      assert.equal(r.body.skipped[0].gameId, 2, "other placeholders still count as a partner");
      const hal = r.body.guest.id;
      assert.equal(db.prepare("SELECT partner_id FROM entries WHERE game_id=4 AND member_id=?").get(bob).partner_id, hal);
      assert.equal(db.prepare("SELECT count(*) AS n FROM entries WHERE game_id=4 AND member_id=?").get(wild).n, 0);
    });
    await t.test("invitations are limited per day and expire", async () => {
      let last;
      for (let i = 0; i < 12; i++) last = await call("POST", "/guests", bobT, { name: `Visitor ${i}`, email: `v${i}@example.test` });
      assert.equal(last.status, 429);
      db.prepare("UPDATE guest_invites SET expires_at=0").run();
      assert.equal((await call("GET", `/guest-invite?token=${tokenFor("v0@example.test")}`)).status >= 400, true);
    });
  } finally { await cleanup({ server, db, directory }); }
});

test("adding a member with an email in use names the account and what to do instead", () => {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-guests-"));
  const db = openDatabase(path.join(directory, "club.sqlite"), true);
  try {
    const password = "Fictional-guests-tests-12345", email = "kim888@example.test";
    const add = (name, address) => addMember(db, { name, email: address, password });
    const refused = message => assert.throws(() => add("New Person", email.toUpperCase()), error => error.status === 409 && message.test(error.message));
    const ann = add("QA Ann", "ann@example.test");
    // Only an exact match of the email field counts: not names, other contact details or similar addresses.
    add(email, "a" + email); add("QA Near", email + ".au");
    db.prepare("UPDATE members SET address=?,phone_home='415-888-8888' WHERE id=?").run(email, ann);
    const kim = add("Kim Yee", email);
    refused(/belongs to Kim Yee, who already has a member account\.$/);
    db.prepare("UPDATE members SET active=0 WHERE id=?").run(kim);
    refused(/belongs to Kim Yee, whose account is inactive\. .*Reactivate as guest\.$/);
    db.prepare("UPDATE members SET active=1 WHERE id=?").run(kim);
    db.prepare("INSERT INTO guest_accounts(member_id,invited_by,created_at) VALUES(?,?,'2026-10-01')").run(kim, ann);
    refused(/belongs to Kim Yee, a guest invited by QA Ann who has not registered yet\. Use Make guest a member, or resend/);
    db.prepare("UPDATE guest_accounts SET activated_at='2026-10-02' WHERE member_id=?").run(kim);
    refused(/belongs to Kim Yee, a registered guest\. Use Make guest a member\.$/);
    db.prepare("DELETE FROM guest_accounts").run();
    db.prepare("UPDATE members SET name='-Guest-',active=0 WHERE id=?").run(kim);
    refused(/belongs to the -Guest- placeholder\.$/);
  } finally { db.close(); rmSync(directory, { recursive: true, force: true }); }
});
