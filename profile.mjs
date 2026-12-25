import { randomBytes } from "node:crypto";
import { HttpError, wildcardType } from "./db.mjs";

// Optional contact details on members (columns defined in schema.sql).
export const CONTACT_FIELDS = Object.freeze({
  address: "address", homePhone: "phone_home", workPhone: "phone_work", cellPhone: "phone_cell"
});
const COLUMNS = Object.values(CONTACT_FIELDS);
const LABELS = { address: "Mailing address", homePhone: "Home phone", workPhone: "Work phone", cellPhone: "Cell phone" };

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
// The view a person starts on after signing in. Kept in the metadata table, so no schema change is needed;
// no row means Calendar (My dates for a guest).
const GUEST_VIEWS = ["calendar", "cards", "slideshow", "profile", "about"];
const MEMBER_VIEWS = [...GUEST_VIEWS, "own", "open", "guests", "documents", "roster", "network"];
const ADMIN_VIEWS = [...MEMBER_VIEWS, "types", "members", "reports"];
export function readStartView(db, id) {
  return db.prepare("SELECT value FROM metadata WHERE key=?").get(`start-view:${id}`)?.value || "calendar";
}
export function saveStartView(db, user, view) {
  const allowed = user.role === "guest" ? GUEST_VIEWS : user.role === "admin" ? ADMIN_VIEWS : MEMBER_VIEWS;
  // "w<id>" is a shared schedule such as Standby, identified by its placeholder member.
  const schedule = user.role !== "guest" && typeof view === "string" && /^w[1-9]\d{0,9}$/.test(view) &&
    wildcardType(db.prepare("SELECT name FROM members WHERE id=? AND active=1").get(Number(view.slice(1)))?.name || "");
  if (!allowed.includes(view) && !schedule) throw new HttpError(400, "Choose a view from the list.");
  if (view === "calendar") db.prepare("DELETE FROM metadata WHERE key=?").run(`start-view:${user.id}`);
  else db.prepare("INSERT INTO metadata(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(`start-view:${user.id}`, view);
  return view;
}
export function auditProfile(db, actor, target, action, detail = "") {
  db.prepare("INSERT INTO profile_audit(created_at,actor_id,actor_name,target_id,target_name,action,detail) VALUES(?,?,?,?,?,?,?)")
    .run(new Date().toISOString(), actor.id, actor.name, target.id, target.name, action, detail);
}
// Administrator access changes are recorded in the metadata table, which needs no schema change:
// key "role-audit:<time>:<target id>:<random>", value JSON naming who changed whom and how.
// actor may be null for changes made from the command line.
export function auditRole(db, actor, target, action) {
  const now = new Date().toISOString();
  db.prepare("INSERT INTO metadata VALUES(?,?)").run(`role-audit:${now}:${target.id}:${randomBytes(4).toString("hex")}`,
    JSON.stringify({ at: now, action, actorId: actor?.id ?? null, actor: actor?.name ?? "command line", targetId: target.id, target: target.name }));
}
// Guests appear once they have registered (activated); an invited guest who has not yet registered stays off the roster.
export function rosterRows(db, includeInactive = false) {
  return db.prepare(`SELECT m.id,m.name,m.email,m.role,m.active,m.address,m.phone_home,m.phone_work,m.phone_cell,g.member_id IS NOT NULL AS guest
    FROM members m LEFT JOIN guest_accounts g ON g.member_id=m.id
    WHERE (g.member_id IS NULL OR g.activated_at IS NOT NULL)${includeInactive ? "" : " AND m.active=1"} ORDER BY m.active DESC,m.name COLLATE NOCASE,m.email`).all()
    .filter(row => !wildcardType(row.name))
    .map(row => ({ id: row.id, name: row.name, email: row.email, role: row.role, active: row.active, guest: Boolean(row.guest),
      address: row.address ?? "", homePhone: row.phone_home ?? "", workPhone: row.phone_work ?? "", cellPhone: row.phone_cell ?? "" }));
}
