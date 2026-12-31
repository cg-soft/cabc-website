import { randomBytes } from "node:crypto";
import { HttpError, hashToken, passwordHash, transaction, wildcardType } from "./db.mjs";
import { entrySnapshot, queueChanges, preference } from "./notifications.mjs";
import { gameTitle } from "./game-types.mjs";
import { validateContact, saveContact, auditRole } from "./profile.mjs";

// Guest accounts. A guest is invited by a member with an email address and plays as that member's partner on the dates they
// are invited to. A guest sees only those dates, can cancel them, can edit a convention card they partner, and can be made a
// member by an administrator (which removes the guest_accounts row). A guest promoted before registering is emailed a new
// link; an unused invitation for a person with no guest_accounts row means that member has not finished registering.
export const INVITE_DAYS = 7;
export const DAILY_INVITES = 10;
export const MAX_DATES = 20;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isGuest = (db, memberId) => !!db.prepare("SELECT 1 FROM guest_accounts WHERE member_id=?").get(memberId);

// A new link replaces any earlier unused one for the same guest. Only the hash is stored.
function newInvite(db, memberId, invitedBy, now) {
  const recent = db.prepare("SELECT count(*) AS n FROM guest_invites WHERE invited_by=? AND created_at>=?").get(invitedBy, new Date(now - 86400000).toISOString()).n;
  if (recent >= DAILY_INVITES) throw new HttpError(429, `You can send at most ${DAILY_INVITES} guest invitations a day. Please try again tomorrow.`);
  db.prepare("DELETE FROM guest_invites WHERE member_id=? AND used_at IS NULL").run(memberId);
  const token = randomBytes(32).toString("hex");
  db.prepare("INSERT INTO guest_invites(token_hash,member_id,invited_by,created_at,expires_at) VALUES(?,?,?,?,?)")
    .run(hashToken(token), memberId, invitedBy, new Date(now).toISOString(), now + INVITE_DAYS * 86400000);
  return token;
}
// The email goes through the same queue as other notices. Its payload holds the link only until the message is sent.
function queueInviteMail(db, guest, inviter, token, now, member = false) {
  const inviterEmail = db.prepare("SELECT email FROM members WHERE id=?").get(inviter.id)?.email || null;
  const payload = { kind: "guest-invite", memberName: guest.name, inviterName: inviter.name, actorEmail: inviterEmail, token, days: INVITE_DAYS, ...(member ? { member: true } : {}) };
  db.prepare("INSERT INTO notification_outbox(id,event_id,member_id,email,payload_json,created_at,next_attempt) VALUES(?,?,?,?,?,?,?)")
    .run(randomBytes(16).toString("hex"), randomBytes(16).toString("hex"), guest.id, guest.email, JSON.stringify(payload), now, now);
}
const snapshot = (db, gameId) => ({ entries: db.prepare("SELECT * FROM entries WHERE game_id=? ORDER BY member_id").all(gameId),
  teams: db.prepare("SELECT * FROM team_members WHERE game_id=? ORDER BY member_id").all(gameId) });

function cleanInput(body) {
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
  if (!email || email.length > 180 || !EMAIL.test(email)) throw new HttpError(400, "Enter the guest's email address.");
  if (name.length < 2 || name.length > 80 || wildcardType(name) || /^-.*-$/.test(name)) throw new HttpError(400, "Enter the guest's name, 2 to 80 characters.");
  const ids = body.gameIds === undefined ? [] : body.gameIds;
  if (!Array.isArray(ids) || ids.length > MAX_DATES || ids.some(id => !Number.isSafeInteger(id) || id <= 0)) throw new HttpError(400, "Choose up to 20 playing dates.");
  return { email, name, gameIds: [...new Set(ids)] };
}

// Invite a guest by email and pair them with the inviting member on the chosen dates. Dates that cannot be used are
// skipped with a reason; they never block the others.
export function inviteGuest(db, { actor, body, today, guestsAllowed, now = Date.now() }) {
  const { email, name, gameIds } = cleanInput(body);
  return transaction(db, () => {
    const inviter = db.prepare("SELECT id,name,active FROM members WHERE id=?").get(actor.id);
    if (!inviter || inviter.active !== 1 || isGuest(db, inviter.id)) throw new HttpError(403, "Only members can invite guests.");
    let guest = db.prepare("SELECT id,name,email,active FROM members WHERE email=?").get(email);
    let pending, created = false;
    if (guest) {
      const row = db.prepare("SELECT activated_at FROM guest_accounts WHERE member_id=?").get(guest.id);
      if (!row) throw new HttpError(409, "That email address already belongs to a club member, so no guest invitation is needed.");
      if (guest.active !== 1) throw new HttpError(409, "That guest account is inactive. Ask an administrator.");
      pending = !row.activated_at;
    } else {
      const result = db.prepare("INSERT INTO members(name,email,password,role) VALUES(?,?,?,'member')").run(name, email, passwordHash(randomBytes(32).toString("hex")));
      guest = { id: Number(result.lastInsertRowid), name, email, active: 1 };
      db.prepare("INSERT INTO guest_accounts(member_id,invited_by,created_at) VALUES(?,?,?)").run(guest.id, actor.id, new Date(now).toISOString());
      pending = true; created = true;
    }
    if (pending) queueInviteMail(db, guest, actor, newInvite(db, guest.id, actor.id, now), now);
    const invited = [], skipped = [];
    const upsert = db.prepare("INSERT INTO entries(game_id,member_id,partner_id) VALUES(?,?,?) ON CONFLICT(game_id,member_id) DO UPDATE SET partner_id=excluded.partner_id");
    for (const gameId of gameIds) {
      const game = db.prepare("SELECT id,date,time,name,acbl_game_type FROM games WHERE id=?").get(gameId);
      const skip = reason => skipped.push({ gameId, date: game?.date ?? null, reason });
      if (!game) { skip("This playing date no longer exists."); continue; }
      if (game.date < today) { skip("Registration for this date is closed."); continue; }
      if (!guestsAllowed(gameId)) { skip("This game does not admit guests."); continue; }
      // A date where you planned to bring "a guest" (the Guest placeholder) is filled by this named guest.
      const current = db.prepare("SELECT e.partner_id,p.name FROM entries e LEFT JOIN members p ON p.id=e.partner_id WHERE e.game_id=? AND e.member_id=?").get(gameId, actor.id);
      const placeholder = current?.partner_id && wildcardType(current.name) === "guest";
      if (current?.partner_id && !placeholder) { skip("You already have a partner for this date."); continue; }
      if (db.prepare("SELECT 1 FROM entries WHERE game_id=? AND member_id=?").get(gameId, guest.id)) { skip("This guest is already registered for this date."); continue; }
      const before = entrySnapshot(db, gameId), auditBefore = snapshot(db, gameId);
      if (placeholder) db.prepare("DELETE FROM entries WHERE game_id=? AND member_id=? AND partner_id=?").run(gameId, current.partner_id, actor.id);
      upsert.run(gameId, actor.id, guest.id);
      upsert.run(gameId, guest.id, actor.id);
      db.prepare("INSERT INTO registration_audit(created_at,actor_id,actor_name,target_id,target_name,game_id,game_date,action,before_json,after_json) VALUES(?,?,?,?,?,?,?,?,?,?)")
        .run(new Date(now).toISOString(), actor.id, actor.name, actor.id, actor.name, gameId, game.date, "register", JSON.stringify(auditBefore), JSON.stringify(snapshot(db, gameId)));
      queueChanges(db, { game, before, after: entrySnapshot(db, gameId), actor, now });
      invited.push({ gameId, date: game.date });
    }
    return { guest: { id: guest.id, name: guest.name, email: guest.email, pending }, created, mailed: pending, invited, skipped };
  });
}

export function resendInvite(db, { actor, guestId, now = Date.now() }) {
  return transaction(db, () => {
    let row = db.prepare("SELECT m.id,m.name,m.email,m.active,g.invited_by,g.activated_at FROM guest_accounts g JOIN members m ON m.id=g.member_id WHERE g.member_id=?").get(guestId);
    const member = !row && actor.role === "admin";
    if (member) row = unfinishedMembers(db).find(m => m.id === guestId);
    if (!row || (!member && row.invited_by !== actor.id && actor.role !== "admin")) throw new HttpError(404, "Guest not found.");
    if (row.activated_at) throw new HttpError(409, "This guest has already registered.");
    if (row.active !== 1) throw new HttpError(409, "That guest account is inactive.");
    queueInviteMail(db, row, actor, newInvite(db, row.id, actor.id, now), now, member);
    return { ok: true };
  });
}

// Members promoted before they registered, whose link (current or expired) is still unused.
const unfinishedMembers = db => db.prepare(`SELECT m.id,m.name,m.email,m.active FROM members m WHERE m.active=1
  AND NOT EXISTS(SELECT 1 FROM guest_accounts g WHERE g.member_id=m.id)
  AND EXISTS(SELECT 1 FROM guest_invites i WHERE i.member_id=m.id AND i.used_at IS NULL) ORDER BY m.name COLLATE NOCASE`).all().map(m => ({ ...m }));

export function listGuests(db, actor, today) {
  const all = actor.role === "admin";
  const rows = db.prepare(`SELECT m.id,m.name,m.email,m.active,g.activated_at,g.invited_by,i.name AS inviter FROM guest_accounts g JOIN members m ON m.id=g.member_id JOIN members i ON i.id=g.invited_by
    ${all ? "" : "WHERE g.invited_by=?"} ORDER BY m.active DESC,m.name COLLATE NOCASE`).all(...(all ? [] : [actor.id]));
  const dates = db.prepare(`SELECT g.id AS gameId,g.date,g.time FROM entries e JOIN games g ON g.id=e.game_id WHERE e.member_id=? AND g.date>=? ${all ? "" : "AND e.partner_id=?"} ORDER BY g.date,g.time`);
  const members = all ? unfinishedMembers(db).map(m => ({ ...m, member: true, activated_at: null, invited_by: actor.id, inviter: "" })) : [];
  return [...rows, ...members].map(row => ({ id: row.id, name: row.name, email: row.email, active: row.active === 1, pending: !row.activated_at, inviter: row.inviter, mine: row.invited_by === actor.id,
    ...(row.member ? { member: true } : {}), dates: dates.all(row.id, today, ...(all ? [] : [actor.id])).map(d => ({ ...d })) }));
}

// What a guest may see: the upcoming dates they are paired on, the partner, and nothing about anyone else.
export function guestDates(db, memberId, today) {
  return db.prepare(`SELECT g.id AS gameId,g.date,g.time,g.name,g.acbl_game_type,p.name AS partnerName FROM entries e JOIN games g ON g.id=e.game_id
    LEFT JOIN members p ON p.id=e.partner_id WHERE e.member_id=? AND g.date>=? ORDER BY g.date,g.time,g.id`).all(memberId, today)
    .map(({ acbl_game_type, name, partnerName, ...row }) => ({ ...row, name: name ? gameTitle({ name, acbl_game_type }, "") : "",
      partner: partnerName && !wildcardType(partnerName) ? partnerName : "" }));
}

// The registration page behind the emailed link.
function liveInvite(db, token, now) {
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) throw new HttpError(410, "This invitation link is not valid. Ask the member who invited you to send a new one.");
  const row = db.prepare(`SELECT i.token_hash,m.id,m.name,m.email,g.member_id IS NULL AS member FROM guest_invites i JOIN members m ON m.id=i.member_id LEFT JOIN guest_accounts g ON g.member_id=i.member_id
    WHERE i.token_hash=? AND i.used_at IS NULL AND i.expires_at>? AND g.activated_at IS NULL AND m.active=1`).get(hashToken(token), now);
  if (!row) throw new HttpError(410, "This invitation link has expired or was already used. Ask the member who invited you to send a new one.");
  return row;
}
export const inviteInfo = (db, token, now = Date.now()) => { const row = liveInvite(db, token, now); return { name: row.name, email: row.email, ...(row.member ? { member: true } : {}) }; };

export function acceptInvite(db, body, now = Date.now()) {
  const password = typeof body.password === "string" ? body.password : "";
  const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
  if (password.length < 12 || password.length > 128) throw new HttpError(400, "Use a password of 12 to 128 characters.");
  if (name.length < 2 || name.length > 80 || wildcardType(name) || /^-.*-$/.test(name)) throw new HttpError(400, "Enter your name, 2 to 80 characters.");
  const contact = validateContact(body);
  const hash = passwordHash(password);
  return transaction(db, () => {
    const invite = liveInvite(db, body.token, now);
    db.prepare("UPDATE members SET name=?,password=? WHERE id=?").run(name, hash, invite.id);
    saveContact(db, invite.id, contact);
    db.prepare("UPDATE guest_accounts SET activated_at=? WHERE member_id=?").run(new Date(now).toISOString(), invite.id);
    db.prepare("UPDATE guest_invites SET used_at=? WHERE member_id=? AND used_at IS NULL").run(new Date(now).toISOString(), invite.id);
    preference(db, invite.id);
    return db.prepare("SELECT * FROM members WHERE id=?").get(invite.id);
  });
}

export function promoteGuest(db, actor, guestId, now = Date.now()) {
  return transaction(db, () => {
    const row = db.prepare("SELECT m.id,m.name,m.email,m.active,g.activated_at FROM guest_accounts g JOIN members m ON m.id=g.member_id WHERE g.member_id=?").get(guestId);
    if (!row) throw new HttpError(404, "Guest not found.");
    if (row.active !== 1) throw new HttpError(409, "This account is inactive.");
    db.prepare("DELETE FROM guest_accounts WHERE member_id=?").run(guestId);
    auditRole(db, actor, row, "made member");
    // Not registered yet: a new link replaces the guest one so they can still choose a password.
    const pending = !row.activated_at;
    if (pending) queueInviteMail(db, row, actor, newInvite(db, row.id, actor.id, now), now, true);
    return { ok: true, name: row.name, pending };
  });
}

// Brings a deactivated person back as a guest, never straight to full membership: they keep no administrator
// access, their old password stops working, and they get an invitation email to choose a new one. An
// administrator can then use Make guest a member. Past games stay; the cancelled future ones do not return.
export function reactivateAsGuest(db, actor, memberId, now = Date.now()) {
  return transaction(db, () => {
    const row = db.prepare("SELECT id,name,email,active FROM members WHERE id=?").get(memberId);
    if (!row) throw new HttpError(404, "Person not found.");
    if (row.active === 1) throw new HttpError(409, "This account is already active.");
    if (wildcardType(row.name) || /^-.*-$/.test(row.name)) throw new HttpError(409, "Shared placeholder accounts cannot be reactivated.");
    db.prepare("UPDATE members SET active=1,deactivated_at=NULL,deactivated_by=NULL,role='member',password=? WHERE id=?").run(passwordHash(randomBytes(32).toString("hex")), memberId);
    db.prepare("DELETE FROM sessions WHERE member_id=?").run(memberId);
    db.prepare("DELETE FROM guest_accounts WHERE member_id=?").run(memberId);
    db.prepare("INSERT INTO guest_accounts(member_id,invited_by,created_at) VALUES(?,?,?)").run(memberId, actor.id, new Date(now).toISOString());
    queueInviteMail(db, row, actor, newInvite(db, memberId, actor.id, now), now);
    auditRole(db, actor, row, "reactivated as guest");
    return { ok: true, name: row.name, email: row.email };
  });
}

// Preview databases only: a sample guest, already registered and invited by the sample member to the next two dates.
export function previewGuest(db, today) {
  const inviter = db.prepare("SELECT id FROM members WHERE email='member@preview.invalid'").get();
  if (!inviter) throw new HttpError(404, "Not found.");
  let guest = db.prepare("SELECT id FROM members WHERE email='guest@preview.invalid'").get();
  if (!guest) {
    const id = Number(db.prepare("INSERT INTO members(name,email,password,role) VALUES('Gwen Guest','guest@preview.invalid',?,'member')").run(passwordHash(randomBytes(32).toString("hex"))).lastInsertRowid);
    const stamp = new Date().toISOString();
    db.prepare("INSERT INTO guest_accounts(member_id,invited_by,created_at,activated_at) VALUES(?,?,?,?)").run(id, inviter.id, stamp, stamp);
    guest = { id };
  }
  const games = db.prepare("SELECT id FROM games WHERE date>=? ORDER BY date,time,id").all(today).filter(g => {
    const e = db.prepare("SELECT partner_id FROM entries WHERE game_id=? AND member_id=?").get(g.id, inviter.id);
    return !db.prepare("SELECT 1 FROM metadata WHERE key=?").get(`no-guests:${g.id}`) && (!e || e.partner_id === guest.id);
  }).slice(0, 2);
  const upsert = db.prepare("INSERT INTO entries(game_id,member_id,partner_id) VALUES(?,?,?) ON CONFLICT(game_id,member_id) DO UPDATE SET partner_id=excluded.partner_id");
  for (const g of games) { upsert.run(g.id, inviter.id, guest.id); upsert.run(g.id, guest.id, inviter.id); }
}
