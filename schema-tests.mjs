import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openDatabase, addMember, verifySchema, ROOT } from "./db.mjs";
import { GAME_TYPES } from "./game-types.mjs";

const scratch = t => { const dir = mkdtempSync(path.join(tmpdir(), "cabc-schema-")); t.after(() => rmSync(dir, { recursive: true, force: true })); return dir; };

test("a new installation gets the complete schema from schema.sql alone", t => {
  const file = path.join(scratch(t), "club.sqlite");
  const db = openDatabase(file, true);
  t.after(() => db.close());
  assert.equal(db.prepare("PRAGMA user_version").get().user_version, 1);
  verifySchema(db);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(row => row.name).sort();
  assert.deepEqual(tables, ["convention_card_editors", "convention_cards", "document_audit", "documents", "entries", "games", "guest_accounts", "guest_invites", "login_history", "members", "metadata", "notification_outbox",
    "notification_preferences", "profile_audit", "registration_audit", "sessions", "slides", "team_members"]);
  assert.equal(db.prepare("SELECT count(*) AS n FROM metadata WHERE key LIKE 'migration:%'").get().n, 0);
  assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
});

test("the repository has one schema file and no migration command", () => {
  assert.equal(existsSync(path.join(ROOT, "migrate.mjs")), false);
  for (const name of ["team", "member-status", "registration-audit", "notification", "documents", "login-history", "profile"])
    assert.equal(existsSync(path.join(ROOT, `${name}-schema.sql`)), false, name);
});

test("the game type list in schema.sql matches game-types.mjs", t => {
  const sql = readFileSync(path.join(ROOT, "schema.sql"), "utf8");
  const listed = /acbl_game_type IN \(([^)]*)\)/.exec(sql)[1].split(",").map(item => item.trim().replace(/'/g, ""));
  assert.deepEqual(listed, Object.keys(GAME_TYPES));
});

test("init is repeatable and keeps existing data", t => {
  const file = path.join(scratch(t), "club.sqlite");
  let db = openDatabase(file, true);
  addMember(db, { name: "Alex Chen", email: "alex@example.test", password: "Schema-fixture-password-1" }, "admin");
  db.prepare("INSERT INTO games(date,time,name,acbl_game_type) VALUES('2098-01-05','11:30','Kept','stac')").run();
  db.close();
  db = openDatabase(file, true);
  t.after(() => db.close());
  assert.equal(db.prepare("SELECT count(*) AS n FROM members").get().n, 1);
  assert.equal(db.prepare("SELECT acbl_game_type FROM games").get().acbl_game_type, "stac");
});

test("startup refuses a database that lacks part of the schema and never alters it", t => {
  const dir = scratch(t), file = path.join(dir, "old.sqlite");
  openDatabase(file, true).close();
  const raw = new DatabaseSync(file);
  raw.exec("ALTER TABLE games DROP COLUMN acbl_game_type");
  raw.close();
  assert.throws(() => openDatabase(file), /schema is incomplete \(missing games\.acbl_game_type\)/);
  const check = new DatabaseSync(file);
  assert.equal(check.prepare("PRAGMA table_info(games)").all().some(column => column.name === "acbl_game_type"), false);
  check.exec("DROP TABLE login_history");
  check.close();
  assert.throws(() => openDatabase(file), /missing (games\.acbl_game_type, )?table login_history/);
});

test("startup refuses an unsupported schema version and a missing database", t => {
  const dir = scratch(t), file = path.join(dir, "v2.sqlite");
  const raw = new DatabaseSync(file); raw.exec("PRAGMA user_version=2"); raw.close();
  assert.throws(() => openDatabase(file), /Incompatible/);
  assert.throws(() => openDatabase(file, true), /Unsupported/);
  assert.throws(() => openDatabase(path.join(dir, "missing.sqlite")), /not initialized/);
  assert.equal(existsSync(path.join(dir, "missing.sqlite")), false);
});
