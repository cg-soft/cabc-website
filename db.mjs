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
// Everything the application needs. A database missing any of it was not created
// from this release's schema.sql, so startup refuses it instead of failing later.
const REQUIRED_COLUMNS = {
  members: ["id", "name", "email", "password", "role", "active", "deactivated_at", "deactivated_by", "address", "phone_home", "phone_work", "phone_cell"],
  sessions: ["hash", "member_id", "expires"],
  games: ["id", "date", "time", "name", "event_type", "acbl_game_type"],
  entries: ["game_id", "member_id", "partner_id"],
  metadata: ["key", "value"],
  team_members: ["game_id", "member_id", "team_id"],
  registration_audit: ["id", "action", "before_json", "after_json"],
  notification_preferences: ["member_id", "enabled", "token"],
  notification_outbox: ["id", "event_id", "member_id", "state", "next_attempt"],
  documents: ["id", "title", "visibility", "content", "revision"],
  document_audit: ["id", "document_id", "action"],
  login_history: ["id", "created_at", "member_id", "remembered"],
  profile_audit: ["id", "actor_id", "target_id", "action", "detail"],
  slides: ["id", "position", "caption", "alt", "contain", "active", "image", "image_type", "portrait", "portrait_type", "revision"],
  convention_cards: ["id", "owner_id", "name", "card_data", "version"],
  convention_card_editors: ["card_id", "member_id"],
  guest_accounts: ["member_id", "invited_by", "created_at", "activated_at"],
  guest_invites: ["token_hash", "member_id", "invited_by", "expires_at", "used_at"]
};
const REQUIRED_TRIGGERS = ["dissolve_team_before_entry_delete", "dissolve_team_before_partner_change", "inactive_session_insert",
  "inactive_session_update", "inactive_entry_insert", "inactive_entry_update", "revoke_inactive_sessions",
  "protect_last_active_admin_update", "protect_last_active_admin_delete"];
export function verifySchema(db) {
  const missing = [];
  for (const [table, columns] of Object.entries(REQUIRED_COLUMNS)) {
    const present = db.prepare(`PRAGMA table_info(${table})`).all().map(column => column.name);
    if (!present.length) missing.push(`table ${table}`);
    else for (const column of columns) if (!present.includes(column)) missing.push(`${table}.${column}`);
  }
  for (const name of REQUIRED_TRIGGERS)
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
export function addMember(db, input, role = "member") {
  const { name, email, password } = validateMember(input);
  if (wildcardType(name) === "director" && db.prepare("SELECT id FROM members WHERE name=?").get(name))
    throw new HttpError(409, "The -Director- placeholder already exists.");
  if (db.prepare("SELECT id FROM members WHERE email=?").get(email)) throw new HttpError(409, "That email address already has an account.");
  const result = db.prepare("INSERT INTO members(name,email,password,role) VALUES(?,?,?,?)")
    .run(name, email, passwordHash(password), role);
  return Number(result.lastInsertRowid);
}
export function clubToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
