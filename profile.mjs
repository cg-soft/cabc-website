import { readFileSync } from "node:fs";
import path from "node:path";
import { HttpError, ROOT, wildcardType } from "./db.mjs";

// Optional contact details on members. Columns are added by the explicit
// profile migration, never at startup, so older databases keep working.
export const CONTACT_FIELDS = Object.freeze({
  address: "address", homePhone: "phone_home", workPhone: "phone_work", cellPhone: "phone_cell"
});
const COLUMNS = Object.values(CONTACT_FIELDS);
const LABELS = { address: "Mailing address", homePhone: "Home phone", workPhone: "Work phone", cellPhone: "Cell phone" };

export function profileAvailable(db) {
  const names = db.prepare("PRAGMA table_info(members)").all().map(column => column.name);
  return COLUMNS.every(name => names.includes(name)) &&
    !!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='profile_audit'").get();
}
export function installProfile(db) {
  // Caller must hold a write transaction; used only for init and explicit migration.
  const existing = db.prepare("PRAGMA table_info(members)").all();
  let applied = false;
  for (const name of COLUMNS) {
    const column = existing.find(item => item.name === name);
    if (!column) { db.exec(`ALTER TABLE members ADD COLUMN ${name} TEXT`); applied = true; }
    else if (column.type.toUpperCase() !== "TEXT") throw new Error(`Existing members.${name} requires manual review.`);
  }
  if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='profile_audit'").get()) applied = true;
  db.exec(readFileSync(path.join(ROOT, "profile-schema.sql"), "utf8"));
  return applied;
}

export function cleanPhone(value, field) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw new HttpError(400, `${LABELS[field]}: enter text.`);
  const text = value.trim().replace(/\s+/g, " ");
  if (!text) return null;
  const match = /^(\+?[0-9 ().-]+?)(?: ?(?:x|ext\.?) ?([0-9]{1,6}))?$/i.exec(text);
  const digits = match ? match[1].replace(/\D/g, "").length : 0;
  if (text.length > 40 || !match || digits < 7 || digits > 15)
    throw new HttpError(400, `${LABELS[field]}: enter a phone number such as (415) 555-0123, optionally with an extension like x123.`);
  return text;
}
export function cleanAddress(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw new HttpError(400, `${LABELS.address}: enter text.`);
  const lines = value.replace(/\r\n?/g, "\n").split("\n").map(line => line.trim().replace(/[ \t]+/g, " ")).filter(Boolean);
  const text = lines.join("\n");
  if (/[\p{Cc}\p{Cf}]/u.test(text.replace(/\n/g, ""))) throw new HttpError(400, `${LABELS.address}: remove unusual characters.`);
  if (lines.length > 5 || text.length > 300)
    throw new HttpError(400, `${LABELS.address}: use at most 5 lines and 300 characters.`);
  return text || null;
}
export function validateContact(body) {
  return {
    address: cleanAddress(body.address),
    homePhone: cleanPhone(body.homePhone, "homePhone"),
    workPhone: cleanPhone(body.workPhone, "workPhone"),
    cellPhone: cleanPhone(body.cellPhone, "cellPhone")
  };
}
export function readContact(db, id) {
  const row = db.prepare("SELECT address,phone_home,phone_work,phone_cell FROM members WHERE id=?").get(id) || {};
  return { address: row.address ?? "", homePhone: row.phone_home ?? "", workPhone: row.phone_work ?? "", cellPhone: row.phone_cell ?? "" };
}
// Returns the names of fields whose stored value changed.
export function saveContact(db, id, contact) {
  const before = readContact(db, id);
  const changed = Object.keys(CONTACT_FIELDS).filter(key => (contact[key] ?? "") !== before[key]);
  if (changed.length)
    db.prepare("UPDATE members SET address=?,phone_home=?,phone_work=?,phone_cell=? WHERE id=?")
      .run(contact.address, contact.homePhone, contact.workPhone, contact.cellPhone, id);
  return changed;
}
export function auditProfile(db, actor, target, action, detail = "") {
  db.prepare("INSERT INTO profile_audit(created_at,actor_id,actor_name,target_id,target_name,action,detail) VALUES(?,?,?,?,?,?,?)")
    .run(new Date().toISOString(), actor.id, actor.name, target.id, target.name, action, detail);
}
export function rosterRows(db, includeInactive = false) {
  return db.prepare(`SELECT name,email,role,active,address,phone_home,phone_work,phone_cell FROM members
    ${includeInactive ? "" : "WHERE active=1"} ORDER BY active DESC,name COLLATE NOCASE,email`).all()
    .filter(row => !wildcardType(row.name))
    .map(row => ({ name: row.name, email: row.email, role: row.role, active: row.active,
      address: row.address ?? "", homePhone: row.phone_home ?? "", workPhone: row.phone_work ?? "", cellPhone: row.phone_cell ?? "" }));
}
