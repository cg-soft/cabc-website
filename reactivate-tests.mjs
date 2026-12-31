import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openDatabase, addMember } from "./db.mjs";
import { startServer, baseUrl, cleanup } from "./test-helpers.mjs";

const password = "Reactivate-fixture-password-2026";
async function fixture(t) {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-react-"));
  const db = openDatabase(path.join(directory, "club.sqlite"), true);
  const ids = {};
  for (const [name, role] of [["Alex Admin", "admin"], ["Mia Member", "member"], ["Old Admin", "admin"], ["-Standby-", "member"]])
    ids[name] = addMember(db, { name, email: `${name.toLowerCase().replace(/\W+/g, "")}@example.test`, password }, role);
  db.prepare("UPDATE members SET active=0 WHERE id IN (?,?)").run(ids["Old Admin"], ids["-Standby-"]);
  const server = await startServer(db, {});
  t.after(async () => { await cleanup({ server, db, directory }); });
  const base = `${baseUrl(server)}/api`;
  const call = async (route, { method = "GET", token, body } = {}) => {
    const response = await fetch(base + route, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, body: await response.json().catch(() => null) };
  };
  const login = async email => (await call("/login", { method: "POST", body: { email, password } })).body?.token;
  return { db, ids, call, login, admin: await login("alexadmin@example.test"), member: await login("miamember@example.test") };
}

test("an administrator reactivates a deactivated person as a pending guest with a new invitation", async t => {
  const { db, ids, call, login, admin } = await fixture(t);
  const id = ids["Old Admin"];
  assert.equal((await call(`/members/${id}/reactivate`, { method: "POST", token: admin, body: {} })).status, 400, "needs confirmation");
  const done = await call(`/members/${id}/reactivate`, { method: "POST", token: admin, body: { confirm: true } });
  assert.equal(done.status, 200);
  const row = db.prepare("SELECT active,role,deactivated_at FROM members WHERE id=?").get(id);
  assert.deepEqual([row.active, row.role, row.deactivated_at], [1, "member", null], "active again, no administrator access");
  const guest = db.prepare("SELECT activated_at,invited_by FROM guest_accounts WHERE member_id=?").get(id);
  assert.equal(guest.activated_at, null); assert.equal(guest.invited_by, ids["Alex Admin"]);
  assert.equal(await login("oldadmin@example.test"), undefined, "the old password no longer works");
  const mail = db.prepare("SELECT payload_json FROM notification_outbox WHERE member_id=?").all(id).map(r => JSON.parse(r.payload_json));
  assert.equal(mail.length, 1); assert.equal(mail[0].kind, "guest-invite");
  const audit = (await call("/reports", { token: admin })).body.roleChanges;
  assert.equal(audit[0].action, "reactivated as guest"); assert.equal(audit[0].target, "Old Admin");
  const promote = await call(`/guests/${id}/promote`, { method: "POST", token: admin, body: { confirm: true } });
  assert.deepEqual([promote.status, promote.body.pending], [200, true], "made a member before registering");
});

test("reactivation is for administrators and for real inactive people only", async t => {
  const { ids, call, admin, member } = await fixture(t);
  assert.equal((await call(`/members/${ids["Old Admin"]}/reactivate`, { method: "POST", token: member, body: { confirm: true } })).status, 403);
  assert.equal((await call(`/members/${ids["Mia Member"]}/reactivate`, { method: "POST", token: admin, body: { confirm: true } })).status, 409, "already active");
  assert.equal((await call(`/members/${ids["-Standby-"]}/reactivate`, { method: "POST", token: admin, body: { confirm: true } })).status, 409, "placeholders stay off");
  assert.equal((await call(`/members/99999/reactivate`, { method: "POST", token: admin, body: { confirm: true } })).status, 404);
});
