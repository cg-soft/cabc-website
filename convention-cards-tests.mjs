import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { once } from "node:events";
import { openDatabase, addMember } from "./db.mjs";
import { createApp } from "./server.mjs";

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
    server = createApp({ db, preview: true, previewToday: "2026-10-24" });
    server.listen(0, "127.0.0.1"); await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    const login = async email => (await (await fetch(`${base}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) })).json()).token;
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
    await t.test("only the owner or an administrator changes editors or deletes", async () => {
      assert.equal((await call("PUT", `/convention-cards/${card.id}/editors`, bob, { editorIds: [] })).status, 403);
      assert.equal((await call("PUT", `/convention-cards/${card.id}/editors`, ann, { editorIds: [ids.Cy] })).body.card.editors[0].name, "QA Cy");
      assert.equal((await call("GET", `/convention-cards/${card.id}`, ann)).body.card.name, "QA Ann and QA Cy", "changing the partner renames the card");
      const copy = await call("POST", "/convention-cards", bob, { copyFrom: card.id, editorIds: [ids.Cy] });
      assert.equal(copy.status, 201);
      assert.deepEqual([copy.body.card.name, copy.body.card.cardData], ["QA Bob and QA Cy", { a: 2, metadata: { partner_names: "QA Bob and QA Cy" } }], "a duplicate copies the contents and carries the new names");
      assert.equal((await call("POST", "/convention-cards", bob, { copyFrom: 9999 })).status, 404);
      assert.equal((await call("DELETE", `/convention-cards/${card.id}`, bob, {})).status, 403);
      assert.equal((await call("DELETE", `/convention-cards/${card.id}`, admin, {})).status, 200);
      assert.equal((await call("GET", `/convention-cards/${card.id}`, ann)).status, 404);
      const actions = db.prepare("SELECT value FROM metadata WHERE key LIKE 'card-audit:%'").all().map(r => JSON.parse(r.value).action).sort();
      assert.deepEqual(actions, ["created", "created", "deleted", "shared"]);
    });
  } finally { server?.close(); db?.close(); rmSync(directory, { recursive: true, force: true }); }
});
