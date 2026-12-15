import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { once } from "node:events";
import { openDatabase, addMember } from "./db.mjs";
import { createApp } from "./server.mjs";

test("administrator role changes", async t => {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-role-"));
  let db, server;
  try {
    db = openDatabase(path.join(directory, "club.sqlite"), true);
    const password = "Fictional-role-tests-12345";
    addMember(db, { name: "-Guest-", email: "guest@example.test", password });
    const one = addMember(db, { name: "QA One", email: "one@example.test", password }, "admin");
    const two = addMember(db, { name: "QA Two", email: "two@example.test", password });
    const gone = addMember(db, { name: "QA Gone", email: "gone@example.test", password });
    db.prepare("UPDATE members SET active=0 WHERE id=?").run(gone);
    db.prepare("INSERT INTO metadata VALUES('preview','1')").run();
    server = createApp({ db, preview: true, previewToday: "2026-10-24" });
    server.listen(0, "127.0.0.1"); await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    const login = async email => (await (await fetch(`${base}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) })).json()).token;
    const role = async (id, token, body) => {
      const r = await fetch(`${base}/api/members/${id}/role`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
      return { status: r.status, body: await r.json() };
    };
    const roleOf = id => db.prepare("SELECT role FROM members WHERE id=?").get(id).role;
    const a = await login("one@example.test"), m = await login("two@example.test");

    await t.test("members cannot change roles and confirmation is required", async () => {
      assert.equal((await role(two, m, { role: "admin", confirm: true })).status, 403);
      assert.equal((await role(two, a, { role: "admin" })).status, 400);
      assert.equal((await role(two, a, { role: "owner", confirm: true })).status, 400);
      assert.equal(roleOf(two), "member");
    });
    await t.test("promotion applies at once without signing the member out", async () => {
      assert.equal((await role(two, a, { role: "admin", confirm: true })).status, 200);
      assert.equal(roleOf(two), "admin");
      assert.equal((await role(one, m, { role: "admin", confirm: true })).body.unchanged, true);
      assert.equal(db.prepare("SELECT count(*) n FROM sessions WHERE member_id=?").get(two).n, 1);
    });
    await t.test("changes are recorded in the audit trail", () => {
      const rows = db.prepare("SELECT value FROM metadata WHERE key LIKE 'role-audit:%' ORDER BY key").all().map(r => JSON.parse(r.value));
      assert.deepEqual(rows.map(r => [r.action, r.actor, r.target]), [["promoted", "QA One", "QA Two"]]);
    });
    await t.test("self-demotion is refused", async () => {
      const r = await role(one, a, { role: "member", confirm: true });
      assert.equal(r.status, 409); assert.equal(roleOf(one), "admin");
    });
    await t.test("demotion removes access and signs the member out", async () => {
      assert.equal((await role(two, a, { role: "member", confirm: true })).status, 200);
      assert.equal(roleOf(two), "member");
      assert.deepEqual(db.prepare("SELECT value FROM metadata WHERE key LIKE 'role-audit:%'").all().map(r => JSON.parse(r.value).action).sort(), ["demoted", "promoted"]);
      assert.equal(db.prepare("SELECT count(*) n FROM sessions WHERE member_id=?").get(two).n, 0);
    });
    await t.test("last administrator, placeholders and inactive accounts are protected", async () => {
      await role(two, a, { role: "admin", confirm: true });
      db.prepare("UPDATE members SET active=0 WHERE id=?").run(two);
      assert.equal((await role(one, a, { role: "member", confirm: true })).status, 409);
      assert.equal((await role(two, a, { role: "member", confirm: true })).status, 409);
      assert.equal((await role(gone, a, { role: "admin", confirm: true })).status, 409);
      assert.equal((await role(1, a, { role: "admin", confirm: true })).status, 400);
      assert.equal((await role(9999, a, { role: "admin", confirm: true })).status, 404);
      assert.equal(roleOf(one), "admin");
      assert.equal(db.prepare("SELECT count(*) n FROM metadata WHERE key LIKE 'role-audit:%'").get().n, 3);
    });
  } finally {
    await new Promise(r => server ? server.close(r) : r()); db?.close(); rmSync(directory, { recursive: true, force: true });
  }
});
