import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openDatabase, addMember, HttpError } from "./db.mjs";
import { cleanPhone, cleanAddress, rosterRows } from "./profile.mjs";
import { reviewMemberMerge, applyMemberMerge, describeMemberMerge } from "./merge-member.mjs";
import { startServer, baseUrl, cleanup } from "./test-helpers.mjs";
import { rosterMatches } from "./public/roster.mjs";

const password = "Profile-fixture-password-2026";
async function fixture(t) {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-profile-"));
  const filename = path.join(directory, "club.sqlite");
  const db = openDatabase(filename, true);
  const ids = {};
  for (const [name, role] of [["Alex Chen", "admin"], ["Jamie Wu", "member"], ["Robin Lin", "member"], ["-Guest-", "member"], ["Dana Fox", "member"]])
    ids[name] = addMember(db, { name, email: `${name.toLowerCase().replace(/\W+/g, "")}@example.test`, password }, role);
  db.prepare("UPDATE members SET active=0 WHERE id=?").run(ids["Dana Fox"]);
  const server = await startServer(db, {});
  const base = `${baseUrl(server)}/api`;
  const request = async (route, { method = "GET", token, body } = {}) => {
    const response = await fetch(base + route, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, body: await response.json().catch(() => null) };
  };
  const login = async email => (await request("/login", { method: "POST", body: { email, password } })).body.token;
  const tokens = { admin: await login("alexchen@example.test"), jamie: await login("jamiewu@example.test"), robin: await login("robinlin@example.test") };
  t.after(async () => { await cleanup({ server, db, directory }); });
  return { db, ids, tokens, request, filename };
}
const audit = db => db.prepare("SELECT * FROM profile_audit ORDER BY id").all();

test("phone numbers and addresses get light validation", () => {
  for (const good of ["(415) 555-0123", "415-555-0123", "+1 415 555 0123", "415.555.0123 x45", "5550123", "415 555 0123 ext. 7", "  415   555 0123 "])
    assert.ok(cleanPhone(good, "cellPhone"), good);
  assert.equal(cleanPhone("  415   555 0123 ", "cellPhone"), "415 555 0123");
  assert.equal(cleanPhone("", "cellPhone"), null);
  assert.equal(cleanPhone("   ", "cellPhone"), null);
  for (const bad of ["abc", "12345", "415-555-0123 call after 5", "1".repeat(16), "<b>4155550123</b>", "415-555-0123x1234567", "4".repeat(41)])
    assert.throws(() => cleanPhone(bad, "homePhone"), HttpError, bad);
  assert.throws(() => cleanPhone(5551234567, "homePhone"), HttpError);
  assert.equal(cleanAddress("12 Main St  \r\n\r\n  San Francisco, CA 94110 "), "12 Main St\nSan Francisco, CA 94110");
  assert.equal(cleanAddress("   "), null);
  assert.throws(() => cleanAddress("1\n2\n3\n4\n5\n6"), HttpError);
  assert.throws(() => cleanAddress("x".repeat(301)), HttpError);
  assert.throws(() => cleanAddress("bad\u0007text"), HttpError);
});

test("members save only their own contact details and clearing removes them", async t => {
  const f = await fixture(t);
  const empty = await f.request("/profile", { token: f.tokens.jamie });
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body.contact, { address: "", homePhone: "", workPhone: "", cellPhone: "" });
  assert.equal(empty.body.delegated, false); assert.equal(empty.body.emailEnabled, true);
  const saved = await f.request("/profile", { method: "PATCH", token: f.tokens.jamie,
    body: { address: "12 Main St\nSan Francisco, CA", homePhone: "", workPhone: "415-555-0100 x2", cellPhone: "(415) 555-0123" } });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.contact, { address: "12 Main St\nSan Francisco, CA", homePhone: "", workPhone: "415-555-0100 x2", cellPhone: "(415) 555-0123" });
  assert.equal((await f.request("/profile", { token: f.tokens.robin })).body.contact.cellPhone, "");
  assert.equal(audit(f.db).length, 0, "self edits are not audited");
  // A member cannot reach another member's profile, by query or body.
  assert.equal((await f.request(`/profile?memberId=${f.ids["Robin Lin"]}`, { token: f.tokens.jamie })).status, 403);
  assert.equal((await f.request("/profile", { method: "PATCH", token: f.tokens.jamie, body: { memberId: f.ids["Robin Lin"], cellPhone: "415-555-9999" } })).status, 403);
  assert.equal((await f.request("/profile")).status, 401);
  assert.equal((await f.request("/profile", { method: "PATCH", token: f.tokens.jamie, body: {} })).status, 200);
  assert.equal((await f.request("/profile", { token: f.tokens.jamie })).body.contact.address, "", "saving blanks clears every field");
});

test("invalid contact details are rejected without any change", async t => {
  const f = await fixture(t);
  await f.request("/profile", { method: "PATCH", token: f.tokens.jamie, body: { cellPhone: "415-555-0123" } });
  for (const body of [{ cellPhone: "not a number" }, { homePhone: "123" }, { address: "x".repeat(301) }, { workPhone: ["415-555-0123"] }]) {
    const result = await f.request("/profile", { method: "PATCH", token: f.tokens.jamie, body: { cellPhone: "415-555-9999", ...body } });
    assert.equal(result.status, 400, JSON.stringify(body));
  }
  assert.equal((await f.request("/profile", { token: f.tokens.jamie })).body.contact.cellPhone, "415-555-0123");
});

test("administrators edit another member's profile and every change is logged without values", async t => {
  const f = await fixture(t);
  const jamie = f.ids["Jamie Wu"];
  const result = await f.request("/profile", { method: "PATCH", token: f.tokens.admin, body: { memberId: jamie, address: "1 Oak St", cellPhone: "415-555-0111" } });
  assert.equal(result.status, 200); assert.equal(result.body.delegated, true); assert.equal(result.body.member.name, "Jamie Wu");
  assert.equal((await f.request("/profile", { token: f.tokens.jamie })).body.contact.address, "1 Oak St");
  // The administrator's own profile is untouched.
  assert.equal((await f.request("/profile", { token: f.tokens.admin })).body.contact.address, "");
  let rows = audit(f.db);
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].actor_name, rows[0].target_name, rows[0].action, rows[0].detail], ["Alex Chen", "Jamie Wu", "contact-details", "address, cellPhone"]);
  assert.equal(JSON.stringify(rows).includes("Oak"), false); assert.equal(JSON.stringify(rows).includes("555"), false);
  // Unchanged saves and own edits through memberId are not logged.
  await f.request("/profile", { method: "PATCH", token: f.tokens.admin, body: { memberId: jamie, address: "1 Oak St", cellPhone: "415-555-0111" } });
  await f.request("/profile", { method: "PATCH", token: f.tokens.admin, body: { memberId: f.ids["Alex Chen"], cellPhone: "415-555-0222" } });
  assert.equal(audit(f.db).length, 1);
  // Email preferences on behalf.
  assert.equal((await f.request("/email/preferences", { method: "PATCH", token: f.tokens.admin, body: { memberId: jamie, enabled: false } })).status, 200);
  assert.equal((await f.request("/profile", { token: f.tokens.jamie })).body.emailEnabled, false);
  assert.equal((await f.request("/email/preferences", { method: "PATCH", token: f.tokens.jamie, body: { memberId: f.ids["Robin Lin"], enabled: false } })).status, 403);
  rows = audit(f.db);
  assert.deepEqual([rows[1].action, rows[1].detail], ["email-preferences", "off"]);
  // Unavailable targets.
  for (const id of [f.ids["-Guest-"], f.ids["Dana Fox"], 99999])
    assert.equal((await f.request(`/profile?memberId=${id}`, { token: f.tokens.admin })).status, 409, String(id));
  assert.equal((await f.request("/profile?memberId=0.5", { token: f.tokens.admin })).status, 400);
});

test("administrator password changes through Profile are logged and sign the member out", async t => {
  const f = await fixture(t);
  const jamie = f.ids["Jamie Wu"], next = "A-brand-new-password-1";
  const route = `/members/${jamie}/password`;
  assert.equal((await f.request(route, { method: "POST", token: f.tokens.jamie, body: { currentPassword: password, newPassword: next, confirmPassword: next, confirm: true } })).status, 403);
  assert.equal((await f.request(route, { method: "POST", token: f.tokens.admin, body: { currentPassword: "wrong", newPassword: next, confirmPassword: next, confirm: true } })).status, 400);
  assert.equal((await f.request(route, { method: "POST", token: f.tokens.admin, body: { currentPassword: password, newPassword: next, confirmPassword: next, confirm: true } })).status, 200);
  const rows = audit(f.db);
  assert.deepEqual(rows.map(r => [r.actor_name, r.target_name, r.action, r.detail]), [["Alex Chen", "Jamie Wu", "password-reset", ""]]);
  assert.equal(JSON.stringify(rows).includes(next), false);
  assert.equal((await f.request("/profile", { token: f.tokens.jamie })).status, 401);
  assert.equal((await f.request("/login", { method: "POST", body: { email: "jamiewu@example.test", password: next } })).status, 200);
});

test("every member can read the active roster; inactive members are administrator-only; placeholders are omitted", async t => {
  const f = await fixture(t);
  await f.request("/profile", { method: "PATCH", token: f.tokens.jamie, body: { address: "12 Main St", cellPhone: "415-555-0123" } });
  assert.equal((await f.request("/roster")).status, 401);
  const asMember = await f.request("/roster?inactive=1", { token: f.tokens.jamie });
  assert.equal(asMember.status, 200);
  assert.deepEqual(asMember.body.members.map(m => m.name), ["Alex Chen", "Jamie Wu", "Robin Lin"]);
  assert.equal(asMember.body.printedBy, "Jamie Wu");
  const roster = await f.request("/roster", { token: f.tokens.admin });
  assert.equal(roster.status, 200);
  assert.deepEqual(roster.body.members.map(m => m.name), ["Alex Chen", "Jamie Wu", "Robin Lin"]);
  assert.equal(roster.body.printedBy, "Alex Chen");
  const jamie = roster.body.members.find(m => m.name === "Jamie Wu");
  assert.deepEqual([jamie.address, jamie.cellPhone, jamie.homePhone, jamie.email], ["12 Main St", "415-555-0123", "", "jamiewu@example.test"]);
  assert.equal(Object.hasOwn(jamie, "password"), false);
  const all = await f.request("/roster?inactive=1", { token: f.tokens.admin });
  assert.deepEqual(all.body.members.map(m => m.name), ["Alex Chen", "Jamie Wu", "Robin Lin", "Dana Fox"]);
  assert.equal(all.body.members.at(-1).active, 0);
  assert.equal(rosterRows(f.db).some(m => m.name === "-Guest-"), false);
});

test("contact details never appear in the session, calendar or members list", async t => {
  const f = await fixture(t);
  await f.request("/profile", { method: "PATCH", token: f.tokens.jamie, body: { address: "SECRET-ADDRESS-9", cellPhone: "415-555-0123" } });
  await f.request("/games", { method: "POST", token: f.tokens.admin, body: { date: "2030-01-07", name: "Monday" } });
  for (const [route, token] of [["/session", f.tokens.robin], ["/session", f.tokens.jamie], ["/calendar?month=2030-01", f.tokens.robin], ["/calendar?month=2030-01", f.tokens.admin], ["/members/manage", f.tokens.admin]]) {
    const result = await f.request(route, { token });
    assert.equal(JSON.stringify(result.body).includes("SECRET-ADDRESS-9"), false, route);
    assert.equal(JSON.stringify(result.body).includes("555-0123"), false, route);
  }
});

test("merging accounts copies contact details the kept account lacks", async t => {
  const f = await fixture(t);
  const keep = f.ids["Jamie Wu"], retire = f.ids["Robin Lin"];
  f.db.prepare("UPDATE members SET phone_cell='415-555-0001' WHERE id=?").run(keep);
  f.db.prepare("UPDATE members SET phone_cell='415-555-0002',phone_home='415-555-0003',address='9 Elm St' WHERE id=?").run(retire);
  const plan = reviewMemberMerge(f.db, "jamiewu@example.test", "robinlin@example.test");
  assert.deepEqual(plan.contactCopied, ["address", "home phone"]);
  assert.match(describeMemberMerge(plan), /Contact details copied to the kept account: address, home phone\./);
  applyMemberMerge(f.db, plan);
  const row = f.db.prepare("SELECT address,phone_home,phone_cell FROM members WHERE id=?").get(keep);
  assert.deepEqual({ ...row }, { address: "9 Elm St", phone_home: "415-555-0003", phone_cell: "415-555-0001" });
});

test("the roster page has a search box that filters on the page and in print", () => {
  const source = readFileSync(new URL("./public/app.js", import.meta.url), "utf8");
  const roster = readFileSync(new URL("./public/roster.mjs", import.meta.url), "utf8");
  assert.match(roster, /data-roster-search/);
  assert.match(source, /document\.addEventListener\("input", event => \{\s*if \(event\.target\.matches\("input\[data-roster-search\]"\)\) rosterScreen\?\.draw\(\)/);
  assert.match(roster, /No people match that search\./);
});

test("roster search ignores phone punctuation without matching digits from other text", () => {
  const people = [
    { name: "Kim Yee", email: "kyee888@example.test", address: "12 Elm St", homePhone: "(415) 555-0101" },
    { name: "Lee Park", email: "lee@example.test", address: "9 Oak St", cellPhone: "(510) 888-0102" },
    { name: "Ana Diaz", email: "ana@example.test", address: "7888 Pine St", workPhone: "415-555-8880 x123" }
  ];
  const found = search => people.filter(person => rosterMatches(person, search)).map(person => person.name);
  assert.deepEqual(found("kyee888@example.test"), ["Kim Yee"]);
  assert.deepEqual(found(" KYEE888@Example.test "), ["Kim Yee"]);
  assert.deepEqual(found("kyee888"), ["Kim Yee"]);
  assert.deepEqual(found("7888 pine"), ["Ana Diaz"]);
  assert.deepEqual(found("ana"), ["Ana Diaz"]);
  assert.deepEqual(found("510888"), ["Lee Park"]);
  assert.deepEqual(found("510.888.0102"), ["Lee Park"]);
  assert.deepEqual(found("(510) 888"), ["Lee Park"]);
  assert.deepEqual(found("4155558880 ext 123"), ["Ana Diaz"]);
  assert.deepEqual(found("888"), ["Kim Yee", "Lee Park", "Ana Diaz"]);
  assert.equal(found("").length, 3);
});

test("the roster page marks guests and can exclude them", () => {
  const roster = readFileSync(new URL("./public/roster.mjs", import.meta.url), "utf8");
  const source = readFileSync(new URL("./public/app.js", import.meta.url), "utf8");
  assert.match(roster, /data-roster-no-guests/);
  assert.match(roster, /member\.guest \? ' <span class="roster-tag">guest<\/span>'/);
  assert.match(roster, /result\.members\.filter\(member => !member\.guest\)/);
  assert.match(source, /input\[data-roster-no-guests\]/);
});

test("each person chooses their own start view from the views they may open", async t => {
  const { db, ids, tokens, request } = await fixture(t);
  const save = (token, view, extra = {}) => request("/profile/start-view", { method: "PATCH", token, body: { view, ...extra } });
  assert.equal((await request("/session", { token: tokens.jamie })).body.startView, "calendar");
  assert.equal((await save(tokens.jamie, "own")).body.startView, "own");
  const signedIn = await request("/login", { method: "POST", body: { email: "jamiewu@example.test", password } });
  assert.equal(signedIn.body.startView, "own");
  assert.equal((await request("/profile", { token: tokens.jamie })).body.startView, "own");
  // A shared schedule is chosen by its placeholder; administrator views and unknown values are refused.
  assert.equal((await save(tokens.jamie, `w${ids["-Guest-"]}`)).status, 200);
  for (const bad of ["reports", "members", "types", `w${ids["Robin Lin"]}`, "w999999", "home", "", null, 3]) assert.equal((await save(tokens.jamie, bad)).status, 400, String(bad));
  assert.equal((await save(tokens.admin, "reports")).status, 200);
  // An administrator cannot read or set another member's choice.
  assert.equal((await save(tokens.admin, "roster", { memberId: ids["Robin Lin"] })).status, 200);
  assert.equal((await request("/session", { token: tokens.robin })).body.startView, "calendar");
  assert.equal("startView" in (await request(`/profile?memberId=${ids["Jamie Wu"]}`, { token: tokens.admin })).body, false);
  // Calendar is the default, so choosing it removes the stored row.
  await save(tokens.jamie, "calendar");
  assert.equal(db.prepare("SELECT count(*) AS n FROM metadata WHERE key=?").get(`start-view:${ids["Jamie Wu"]}`).n, 0);
});
