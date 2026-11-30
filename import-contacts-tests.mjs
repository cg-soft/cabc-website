import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { openDatabase, addMember } from "./db.mjs";
import { importContacts, parseContacts } from "./import-contacts.mjs";
import { readContact } from "./profile.mjs";

function fixture(t) {
  const dir = mkdtempSync(path.join(tmpdir(), "cabc-contacts-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const database = path.join(dir, "club.sqlite");
  const db = openDatabase(database, true);
  const ids = {};
  for (const [name, role] of [["Alex Chen", "admin"], ["Jamie Wu", "member"], ["Robin Lin", "member"], ["Dana Fox", "member"]])
    ids[name] = addMember(db, { name, email: `${name.split(" ")[0].toLowerCase()}@example.test`, password: "Contacts-fixture-2026" }, role);
  db.prepare("UPDATE members SET active=0 WHERE id=?").run(ids["Dana Fox"]);
  const csv = (text, mode = 0o600) => { const file = path.join(dir, "contacts.csv"); writeFileSync(file, text); chmodSync(file, mode); return file; };
  return { db, ids, database, csv };
}

test("dry run reports changes without writing; apply stores details", t => {
  const { db, ids, database, csv } = fixture(t);
  const file = csv('email,address,home-phone,cell-phone\nJamie@example.test,"1 Main St\nSan Francisco, CA",(415) 555-0100,415-555-0123\nrobin@example.test,,,+1 415 555 0199 x12\n');
  const dry = importContacts({ csvPath: file, database });
  assert.deepEqual([dry.dryRun, dry.updated, dry.fieldsSet], [true, 2, 4]);
  assert.equal(readContact(db, ids["Jamie Wu"]).address, "");
  const done = importContacts({ csvPath: file, database, apply: true });
  assert.equal(done.updated, 2);
  assert.deepEqual(readContact(db, ids["Jamie Wu"]), { address: "1 Main St\nSan Francisco, CA", homePhone: "(415) 555-0100", workPhone: "", cellPhone: "415-555-0123" });
  assert.equal(readContact(db, ids["Robin Lin"]).cellPhone, "+1 415 555 0199 x12");
  assert.equal(importContacts({ csvPath: file, database, apply: true }).updated, 0);
});

test("existing values are kept unless --overwrite; blank cells never clear", t => {
  const { db, ids, database, csv } = fixture(t);
  db.prepare("UPDATE members SET phone_home='(415) 555-0100', address='Old Street' WHERE id=?").run(ids["Jamie Wu"]);
  const file = csv("email,address,home-phone,work-phone\njamie@example.test,,(415) 555-0111,(415) 555-0122\n");
  const kept = importContacts({ csvPath: file, database, apply: true });
  assert.deepEqual([kept.fieldsSet, kept.fieldsKept], [1, 1]);
  assert.deepEqual(readContact(db, ids["Jamie Wu"]), { address: "Old Street", homePhone: "(415) 555-0100", workPhone: "(415) 555-0122", cellPhone: "" });
  importContacts({ csvPath: file, database, apply: true, overwrite: true });
  const after = readContact(db, ids["Jamie Wu"]);
  assert.equal(after.homePhone, "(415) 555-0111");
  assert.equal(after.address, "Old Street");
});

test("any invalid row rejects the whole file without echoing values", t => {
  const { db, ids, database, csv } = fixture(t);
  const syntax = csv("email,cell-phone\njamie@example.test,(415) 555-0100\nrobin@example.test,12345\nalex@example.test,(415) 555-0103\nalex@example.test,(415) 555-0104\n");
  assert.throws(() => importContacts({ csvPath: syntax, database, apply: true }), error => {
    assert.match(error.message, /Line 3: Cell phone/);
    assert.match(error.message, /Line 5: Duplicate email/);
    assert.doesNotMatch(error.message, /12345|555-010|555-0103|555-0104/);
    return true;
  });
  const lookup = csv("email,cell-phone\njamie@example.test,(415) 555-0100\nnobody@example.test,(415) 555-0101\ndana@example.test,(415) 555-0102\n");
  assert.throws(() => importContacts({ csvPath: lookup, database, apply: true }), error => {
    assert.match(error.message, /Line 3: no member/);
    assert.match(error.message, /Line 4: member is inactive/);
    assert.doesNotMatch(error.message, /555-010|555-0102/);
    return true;
  });
  assert.equal(readContact(db, ids["Jamie Wu"]).cellPhone, "");
});

test("header, permission and migration checks", t => {
  const { db, database, csv } = fixture(t);
  assert.throws(() => parseContacts("name,email\nA,a@example.test\n"), /email column plus/);
  assert.throws(() => parseContacts("email\na@example.test\n"), /email column plus/);
  assert.throws(() => importContacts({ csvPath: csv("email,cell-phone\njamie@example.test,(415) 555-0100\n", 0o644), database }), /permissions to 600/);
  db.exec("DROP TABLE profile_audit");
  assert.throws(() => importContacts({ csvPath: csv("email,cell-phone\njamie@example.test,(415) 555-0100\n"), database }), /migrate\.mjs profile/);
});

test("command line prints a summary and --help", t => {
  const { database, csv } = fixture(t);
  const file = csv("email,cell-phone\njamie@example.test,(415) 555-0100\n");
  const run = (...args) => spawnSync(process.execPath, ["import-contacts.mjs", ...args], { cwd: path.dirname(new URL(import.meta.url).pathname), env: { ...process.env, DB_PATH: database }, encoding: "utf8" });
  const dry = run(file);
  assert.match(dry.stdout, /DRY RUN: would update 1 of 1/);
  assert.match(run(file, "--apply").stdout, /IMPORT COMPLETE: updated 1 of 1/);
  assert.match(run("--help").stdout, /Usage/);
  assert.equal(run(file, "--bogus").status, 1);
});
