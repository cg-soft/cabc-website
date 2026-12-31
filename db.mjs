import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync, timingSafeEqual, createHash } from "node:crypto";
import { mkdirSync, existsSync, readFileSync, chmodSync, lstatSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const SCHEMA = 1;
export const hashToken = (token) => createHash("sha256").update(token).digest("hex");
export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export function passwordHash(password, salt = randomBytes(16).toString("hex")) {
  const hash = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `${salt}:${hash.toString("hex")}`;
}
export function passwordMatches(password, stored) {
  const [salt, expected] = stored.split(":");
  if (!salt || !expected) return false;
  const actual = Buffer.from(passwordHash(password, salt).split(":")[1], "hex");
  const target = Buffer.from(expected, "hex");
  return actual.length === target.length && timingSafeEqual(actual, target);
}
export function privateFile(filename, create = false) {
  const absolute = path.resolve(filename);
  const publicRoots = [path.join(ROOT, "public"), process.env.PUBLIC_DIR && path.resolve(process.env.PUBLIC_DIR)].filter(Boolean);
  for (const root of [...publicRoots]) if (existsSync(root)) publicRoots.push(realpathSync(root));
  const publicPath = value => publicRoots.some(root => value === root || value.startsWith(root + path.sep));
  if (publicPath(absolute) ||
      absolute.split(path.sep).some((segment) => ["public", "public_html", "preview", "dist", "node_modules"].includes(segment)))
    throw new Error("Database must be outside public and build directories, including web document roots.");
  for (let part = absolute; part !== path.dirname(part); part = path.dirname(part)) {
    if (existsSync(part) && lstatSync(part).isSymbolicLink()) throw new Error("Private database paths cannot contain symlinks.");
  }
  if (existsSync(absolute) && !lstatSync(absolute).isFile()) throw new Error("Database path must be a regular file.");
  if (create) mkdirSync(path.dirname(absolute), { recursive: true, mode: 0o700 });
  if (existsSync(path.dirname(absolute)) && publicPath(realpathSync(path.dirname(absolute))))
    throw new Error("Database path is public.");
  return absolute;
}
export function openDatabase(filename = process.env.DB_PATH || path.join(ROOT, "data/club.sqlite"), initialize = false) {
  const file = privateFile(filename, initialize);
  if (!initialize && !existsSync(file)) throw new Error("Database not initialized. Run node manage.mjs init first.");
  const db = new DatabaseSync(file, { allowExtension: false });
  try {
    db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
    const version = db.prepare("PRAGMA user_version").get().user_version;
    if (initialize) {
      if (version !== 0 && version !== SCHEMA) throw new Error("Unsupported database version.");
      db.exec("BEGIN IMMEDIATE");
      try {
        // schema.sql is idempotent (IF NOT EXISTS); it is the complete schema.
        db.exec(readFileSync(path.join(ROOT, "schema.sql"), "utf8"));
        db.exec("COMMIT");
      }
      catch (error) { db.exec("ROLLBACK"); throw error; }
    } else if (version !== SCHEMA) throw new Error("Incompatible database schema. Startup never migrates databases.");
    verifySchema(db);
    chmodSync(file, 0o600);
    db.exec("PRAGMA journal_mode=WAL;");
    return db;
  } catch (error) { db.close(); throw error; }
}
export function transaction(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try { const value = fn(); db.exec("COMMIT"); return value; }
  catch (error) { db.exec("ROLLBACK"); throw error; }
}
// What this release's schema.sql defines: every table with its columns and every trigger. It is read once
// from a throwaway in-memory database, so there is no second list to keep in step with schema.sql.
let expectedSchema;
function schemaFromFile() {
  const reference = new DatabaseSync(":memory:");
  try {
    reference.exec(readFileSync(path.join(ROOT, "schema.sql"), "utf8"));
    const tables = reference.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(row => row.name);
    return {
      columns: Object.fromEntries(tables.map(table => [table, reference.prepare(`PRAGMA table_info(${table})`).all().map(column => column.name)])),
      triggers: reference.prepare("SELECT name FROM sqlite_master WHERE type='trigger' ORDER BY name").all().map(row => row.name)
    };
  } finally { reference.close(); }
}
// A database missing any table, column or trigger from schema.sql was not created from this release,
// so startup refuses it instead of failing later.
export function verifySchema(db) {
  const missing = [];
  expectedSchema ??= schemaFromFile();
  for (const [table, columns] of Object.entries(expectedSchema.columns)) {
    const present = db.prepare(`PRAGMA table_info(${table})`).all().map(column => column.name);
    if (!present.length) missing.push(`table ${table}`);
    else for (const column of columns) if (!present.includes(column)) missing.push(`${table}.${column}`);
  }
  for (const name of expectedSchema.triggers)
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='trigger' AND name=?").get(name)) missing.push(`trigger ${name}`);
  if (missing.length)
    throw new Error(`Database schema is incomplete (missing ${missing.slice(0, 6).join(", ")}${missing.length > 6 ? ", ..." : ""}). Create a new database with node manage.mjs init, or restore a backup. Startup never changes an existing schema.`);
}
export const WILDCARD_TYPES = Object.freeze({ "-Unavailable-": "unavailable", "-Standby-": "standby", "-Guest-": "guest", "-Director-": "director" });
// Only these exact account names receive placeholder behavior; any other member
// name is an ordinary account. The type decides how assignments are treated:
// guest completes a playing pair; the other wildcards are member states.
export function wildcardType(name) {
  const key = String(name ?? "").trim();
  return Object.hasOwn(WILDCARD_TYPES, key) ? WILDCARD_TYPES[key] : null;
}
export function validateMember(body) {
  const name = String(body.name || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  if (name.length < 2 || name.length > 80) throw new HttpError(400, "Enter a name between 2 and 80 characters.");
  if (email.length > 180 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Enter a valid email address.");
  if (password.length < 12 || password.length > 128) throw new HttpError(400, "Use a password of 12 to 128 characters.");
  return { name, email, password };
}
// Why an email address cannot be used for a new account, naming its holder and what to do instead (null when it is free).
// Administrators only: inactive people and unregistered guests hold their address but are not on the normal roster.
function emailTaken(db, email) {
  const row = db.prepare(`SELECT m.name,m.active,g.member_id IS NOT NULL AS guest,g.activated_at,i.name AS inviter FROM members m
    LEFT JOIN guest_accounts g ON g.member_id=m.id LEFT JOIN members i ON i.id=g.invited_by WHERE m.email=?`).get(email);
  if (!row) return null;
  if (wildcardType(row.name)) return `That email address belongs to the ${row.name} placeholder.`;
  if (row.active !== 1) return `That email address belongs to ${row.name}, whose account is inactive. If they have no other account, use Reactivate as guest.`;
  if (row.guest && !row.activated_at) return `That email address belongs to ${row.name}, a guest invited by ${row.inviter} who has not registered yet. Resend the invitation from Invite a guest, then use Make guest a member once they register.`;
  if (row.guest) return `That email address belongs to ${row.name}, a registered guest. Use Make guest a member.`;
  return `That email address belongs to ${row.name}, who already has a member account.`;
}
export function addMember(db, input, role = "member") {
  const { name, email, password } = validateMember(input);
  if (wildcardType(name) === "director" && db.prepare("SELECT id FROM members WHERE name=?").get(name))
    throw new HttpError(409, "The -Director- placeholder already exists.");
  const taken = emailTaken(db, email);
  if (taken) throw new HttpError(409, taken);
  const result = db.prepare("INSERT INTO members(name,email,password,role) VALUES(?,?,?,?)")
    .run(name, email, passwordHash(password), role);
  return Number(result.lastInsertRowid);
}
export function clubToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
