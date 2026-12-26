import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openDatabase, addMember } from "./db.mjs";
import { processQueue, setPreference } from "./notifications.mjs";
import { startServer, baseUrl, loginWith, cleanup } from "./test-helpers.mjs";

test("convention cards", async t => {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-cards-"));
  let db, server;
  try {
    db = openDatabase(path.join(directory, "club.sqlite"), true);
    const password = "Fictional-cards-tests-12345";
    addMember(db, { name: "-Guest-", email: "guest@example.test", password });
    addMember(db, { name: "QA Admin", email: "admin@example.test", password }, "admin");
    const ids = {};
    for (const n of ["Ann", "Bob", "Cy"]) ids[n] = addMember(db, { name: `QA ${n}`, email: `${n}@example.test`, password });
    db.prepare("INSERT INTO metadata VALUES('preview','1')").run();
    server = await startServer(db);
    const base = baseUrl(server);
    const login = loginWith(base, password);
    const admin = await login("admin@example.test"), ann = await login("Ann@example.test"), bob = await login("Bob@example.test"), cy = await login("Cy@example.test");
    const call = async (method, route, token, body) => {
      const r = await fetch(`${base}/api${route}`, { method, headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
      return { status: r.status, body: await r.json() };
    };
    let card;
    await t.test("signed-in members only; creating a card for a pair", async () => {
      assert.equal((await call("GET", "/convention-cards")).status, 401);
      assert.equal((await call("POST", "/convention-cards", ann, { copyFrom: "x" })).status, 400);
      assert.equal((await call("POST", "/convention-cards", ann, { name: "Ann & Bob", editorIds: [999] })).status, 400);
      assert.equal((await call("POST", "/convention-cards", ann, { editorIds: [ids.Bob, ids.Cy] })).status, 400, "a card has a single partner");
      for (const body of [{}, { editorIds: [] }, { editorIds: [ids.Ann] }]) {
        const refused = await call("POST", "/convention-cards", ann, body);
        assert.deepEqual([refused.status, refused.body.error], [400, "Choose the partner who plays this card."]);
      }
      const made = await call("POST", "/convention-cards", ann, { name: "Ann & Bob", editorIds: [ids.Bob, ids.Ann] });
      assert.equal(made.status, 201);
      card = made.body.card;
      assert.equal(card.name, "QA Ann and QA Bob", "named for the owner and the partner, whatever name the client sends");
      assert.deepEqual([card.role, card.version, card.cardData, card.editors.map(e => e.name)], ["owner", 1, null, ["QA Bob"]]);
    });
    await t.test("everybody can read; only owner and editors save", async () => {
      assert.equal((await call("GET", `/convention-cards/${card.id}`, cy)).body.card.role, "viewer");
      assert.equal((await call("GET", "/convention-cards", cy)).body.cards.length, 1);
      assert.equal((await call("PUT", `/convention-cards/${card.id}`, cy, { version: 1, cardData: { a: 1 } })).status, 403);
      const saved = await call("PUT", `/convention-cards/${card.id}`, bob, { version: 1, cardData: { a: 1 } });
      assert.equal(saved.status, 200); assert.equal(saved.body.card.version, 2); assert.deepEqual(saved.body.card.cardData, { a: 1 });
    });
    await t.test("a stale save gets the current card back", async () => {
      const r = await call("PUT", `/convention-cards/${card.id}`, ann, { version: 1, cardData: { a: 2 } });
      assert.equal(r.status, 409);
      assert.deepEqual([r.body.conflict.version, r.body.conflict.card_data], [2, { a: 1 }]);
      assert.equal((await call("PUT", `/convention-cards/${card.id}`, ann, { version: 2, cardData: { a: 2 } })).status, 200);
      assert.equal((await call("PUT", `/convention-cards/${card.id}`, ann, { version: 3, cardData: [1] })).status, 400);
      assert.equal((await call("PUT", `/convention-cards/${card.id}`, ann, { version: 3, cardData: { big: "x".repeat(270000) } })).status, 413);
    });
    await t.test("the partner is fixed; duplicate for another, and either player or an administrator deletes", async () => {
      for (const token of [ann, admin])
        assert.equal((await call("PUT", `/convention-cards/${card.id}/editors`, token, { editorIds: [ids.Cy] })).status, 404);
      const copy = await call("POST", "/convention-cards", bob, { copyFrom: card.id, editorIds: [ids.Cy] });
      assert.equal(copy.status, 201);
      assert.deepEqual([copy.body.card.name, copy.body.card.cardData], ["QA Bob and QA Cy", { a: 2, metadata: { partner_names: "QA Bob and QA Cy" } }], "a duplicate copies the contents and carries the new names");
      assert.equal((await call("POST", "/convention-cards", bob, { copyFrom: 9999, editorIds: [ids.Cy] })).status, 404);
      assert.equal((await call("DELETE", `/convention-cards/${card.id}`, cy, {})).status, 403);
      const notices = () => db.prepare("SELECT member_id,payload_json FROM notification_outbox ORDER BY rowid").all()
        .map(r => ({ id: r.member_id, ...JSON.parse(r.payload_json) })).filter(r => r.kind === "card-deleted");
      assert.equal((await call("DELETE", `/convention-cards/${card.id}`, bob, {})).status, 200);
      assert.deepEqual(notices().map(n => [n.id, n.card.name, n.actorName]), [[ids.Ann, "QA Ann and QA Bob", "QA Bob"]], "only the other player is told");
      assert.equal((await call("GET", `/convention-cards/${card.id}`, ann)).status, 404);
      const actions = db.prepare("SELECT value FROM metadata WHERE key LIKE 'card-audit:%'").all().map(r => JSON.parse(r.value).action).sort();
      assert.deepEqual(actions, ["created", "created", "deleted"]);
    });
  } finally { await cleanup({ server, db, directory }); }
});

test("the partner is emailed about a new or duplicated convention card", async t => {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-card-mail-"));
  const db = openDatabase(path.join(directory, "club.sqlite"), true);
  const password = "Fictional-cards-tests-12345";
  const ids = {};
  for (const n of ["Ann", "Bob", "Cy"]) ids[n] = addMember(db, { name: `QA ${n}`, email: `${n.toLowerCase()}@example.test`, password });
  db.prepare("INSERT INTO metadata VALUES('preview','1')").run();
  const server = await startServer(db);
  t.after(() => cleanup({ server, db, directory }));
  const base = baseUrl(server), login = loginWith(base, password);
  const ann = await login("ann@example.test"), cy = await login("cy@example.test");
  const create = async (token, body) => {
    const r = await fetch(`${base}/api/convention-cards`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
    assert.equal(r.status, 201);
    return (await r.json()).card;
  };
  const queued = () => db.prepare("SELECT member_id,payload_json FROM notification_outbox ORDER BY rowid").all()
    .map(r => ({ to: r.member_id, ...JSON.parse(r.payload_json) }));
  const card = await create(ann, { editorIds: [ids.Bob] });
  assert.deepEqual(queued().map(n => [n.to, n.kind, n.copied, n.card.id]), [[ids.Bob, "card-shared", false, card.id]]);
  const copy = await create(cy, { copyFrom: card.id, editorIds: [ids.Bob] });
  assert.deepEqual([queued()[1].to, queued()[1].copied], [ids.Bob, true]);
  setPreference(db, ids.Bob, false);
  await create(ann, { editorIds: [ids.Bob] });
  assert.equal(queued().length, 2, "opted-out people get nothing");
  setPreference(db, ids.Bob, true);
  db.prepare("DELETE FROM convention_card_editors WHERE card_id=?").run(copy.id);
  // Delivery is refused for preview data, so drop the flag the test server needed.
  db.prepare("DELETE FROM metadata WHERE key='preview'").run();
  const sent = [];
  await processQueue(db, { transport: { async sendMail(m) { sent.push(m); } }, site: "https://cabc.test" });
  assert.equal(sent.length, 1, "no email once they are no longer the partner");
  assert.equal(sent[0].to, "bob@example.test");
  assert.equal(sent[0].replyTo, "ann@example.test");
  assert.equal(sent[0].subject, "QA Ann added you to a convention card");
  assert.match(sent[0].text, new RegExp(`https://cabc\\.test/#cards/${card.id}\n`));
  assert.match(sent[0].text, /#email-opt-out\//);
  // A deletion notice is still delivered although the card is gone.
  const second = await create(ann, { editorIds: [ids.Cy] });
  assert.equal((await fetch(`${base}/api/convention-cards/${second.id}`, { method: "DELETE", headers: { "Content-Type": "application/json", Authorization: `Bearer ${ann}` }, body: "{}" })).status, 200);
  sent.length = 0;
  await processQueue(db, { transport: { async sendMail(m) { sent.push(m); } }, site: "https://cabc.test" });
  assert.deepEqual(sent.map(m => [m.to, m.subject, m.replyTo]), [["cy@example.test", "QA Ann deleted a convention card", "ann@example.test"]]);
  assert.match(sent[0].text, /deleted the convention card QA Ann and QA Cy\./);
  assert.match(sent[0].text, /#email-opt-out\//);
});
