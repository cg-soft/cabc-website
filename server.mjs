import http from "node:http";
import { readFile } from "node:fs/promises";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { VERSION } from "./release.mjs";
import { PDF_ASSETS } from "./pdf-assets.mjs";
import { createDocumentHandler } from "./documents.mjs";
import { createCardHandler } from "./convention-cards.mjs";
import { createSlideHandler } from "./slides.mjs";
import { previewGuest, isGuest, inviteGuest, resendInvite, listGuests, guestDates, inviteInfo, acceptInvite, promoteGuest, reactivateAsGuest } from "./guests.mjs";
import { registeredGamesCalendar } from "./icalendar.mjs";
import { partnershipGraph } from "./partnership-graph.mjs";
import { pairFrequency, logins as loginReport, neverLoggedIn, roleChanges, actingActivity, reportDays } from "./reports.mjs";
import { preference, setPreference, entrySnapshot, queueChanges } from "./notifications.mjs";
import { cleanGameType, gameTitle, DEFAULT_GAME_TYPE } from "./game-types.mjs";
import { validateContact, readContact, saveContact, auditProfile, auditRole, rosterRows, readStartView, saveStartView } from "./profile.mjs";
import { ROOT, openDatabase, verifySchema, passwordHash, passwordMatches, hashToken, transaction, addMember, clubToday, HttpError, wildcardType, WILDCARD_TYPES } from "./db.mjs";

// The convention card editor (built from card-build/ into public/card/): its page and hashed assets only.
const CARD_ASSET = /^\/card\/(?:index\.html|assets\/[A-Za-z0-9_.-]+\.(?:js|css|pdf|ttf|webp))$/;
const HELP_ASSETS = new Set(Array.from({ length: 6 }, (_, i) => `/help/step-${i + 1}.png`));
const SERVER_STARTED_AT = new Date().toISOString();
const SESSION_COOKIE = "__Host-cabc_session";
const REMEMBER_SECONDS = 30 * 24 * 3600;
const cookieHeader = (token = "") => `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${token ? REMEMBER_SECONDS : 0}; HttpOnly; Secure; SameSite=Strict`;
function cookieToken(req) {
  const values = (req.headers.cookie || "").split(";").map(part => part.trim())
    .filter(part => part.startsWith(`${SESSION_COOKIE}=`));
  if (values.length !== 1) return "";
  const token = values[0].slice(SESSION_COOKIE.length + 1);
  return /^[a-f0-9]{64}$/.test(token) ? token : "";
}
function requestToken(req) {
  // An explicit, invalid Authorization header must never fall back to a cookie.
  if (req.headers.authorization !== undefined)
    return /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization)?.[1] || "";
  return cookieToken(req);
}
const cookieAuth = req => req.headers.authorization === undefined && !!cookieToken(req);
const csrfToken = token => hashToken(`cabc-csrf:${token}`);

export function createApp({ db = openDatabase(), preview = false, previewToday,
  publicDir = process.env.PUBLIC_DIR || path.join(ROOT, "public") } = {}) {
  if (typeof publicDir !== "string" || !path.isAbsolute(publicDir))
    throw new Error("PUBLIC_DIR must be an absolute path to the public files, for example /home/ACCOUNT/public_html. Shell shortcuts such as ~ are not expanded.");
  const publicRoot = path.resolve(publicDir);
  verifySchema(db);
  if (preview && db.prepare("SELECT value FROM metadata WHERE key='preview'").get()?.value !== "1")
    throw new Error("Preview access is restricted to an explicitly seeded preview database.");
  const today = () => preview && previewToday ? previewToday : clubToday();
  const dummy = passwordHash(randomBytes(32).toString("hex"));
  const attempts = new Map();
  const passwordAttempts = new Map();
  function passwordLimit(memberId) {
    const now = Date.now();
    if (passwordAttempts.size > 1000)
      for (const [id, value] of passwordAttempts) if (value.until <= now) passwordAttempts.delete(id);
    let value = passwordAttempts.get(memberId);
    if (!value || value.until <= now) {
      value = { count: 0, until: now + 15 * 60000 };
      passwordAttempts.set(memberId, value);
    }
    if (++value.count > 5)
      throw new HttpError(429, "Too many password-change attempts. Please wait 15 minutes.");
  }
  function limit(req) {
    const key = req.socket.remoteAddress;
    const now = Date.now();
    if (attempts.size > 1000) for (const [ip, state] of attempts) if (state.until < now) attempts.delete(ip);
    let state = attempts.get(key);
    if (!state || state.until < now) { state = { count: 0, until: now + 900000 }; attempts.set(key, state); }
    if (++state.count > 30) throw new HttpError(429, "Too many sign-in attempts. Please wait 15 minutes.");
  }
  const wildcardNames = Object.keys(WILDCARD_TYPES);
  function wildcardMembers() {
    return db.prepare(`SELECT id,name FROM members WHERE name IN (${wildcardNames.map(() => "?").join(",")})`).all(...wildcardNames);
  }
  function session(member, remembered = false) {
    if (!member || member.active !== 1) throw new HttpError(401, "Email or password is incorrect.");
    if (wildcardType(member.name)) {
      db.prepare("DELETE FROM sessions WHERE member_id=?").run(member.id);
      throw new HttpError(401, "This placeholder account cannot sign in.");
    }
    db.prepare("DELETE FROM sessions WHERE expires<?").run(Date.now());
    const token = randomBytes(32).toString("hex");
    db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(hashToken(token), member.id,
      Date.now() + (remembered ? REMEMBER_SECONDS * 1000 : 12 * 3600000));
    return { token, member: { id: member.id, name: member.name, role: isGuest(db, member.id) ? "guest" : member.role } };
  }
  function auth(req) {
    const token = requestToken(req);
    if (!/^[a-f0-9]{64}$/.test(token)) throw new HttpError(401, "Please sign in again.");
    const user = db.prepare("SELECT m.id,m.name,CASE WHEN EXISTS(SELECT 1 FROM guest_accounts g WHERE g.member_id=m.id) THEN 'guest' ELSE m.role END AS role FROM members m JOIN sessions s ON s.member_id=m.id WHERE s.hash=? AND s.expires>? AND m.active=1")
      .get(hashToken(token), Date.now());
    if (!user) throw new HttpError(401, "Your session has expired. Please sign in again.");
    if (wildcardType(user.name)) throw new HttpError(401, "This placeholder account cannot sign in.");
    if (cookieAuth(req) && !["GET", "HEAD"].includes(req.method)) {
      const supplied = req.headers["x-csrf-token"];
      if (req.headers["sec-fetch-site"] === "cross-site" ||
          typeof supplied !== "string" || !/^[a-f0-9]{64}$/.test(supplied) ||
          !timingSafeEqual(Buffer.from(supplied), Buffer.from(csrfToken(token))))
        throw new HttpError(403, "Your sign-in changed or this request could not be verified. Reload the page and try again.");
    }
    // Sliding remembered sign-in: each cookie-authenticated visit renews the
    // 30 days, at most hourly. Ordinary 12-hour bearer sessions never slide.
    if (!preview && cookieAuth(req)) {
      const now = Date.now(), renewed = now + REMEMBER_SECONDS * 1000;
      const changed = db.prepare("UPDATE sessions SET expires=? WHERE hash=? AND expires<?").run(renewed, hashToken(token), renewed - 3600000);
      if (changed.changes && req.cabcResponse && !req.cabcResponse.headersSent) req.cabcResponse.setHeader("Set-Cookie", cookieHeader(token));
    }
    return user;
  }
  // Guests may use only these requests: see and cancel their own dates, keep their profile, and sign out.
  const GUEST_REQUESTS = new Set(["GET /api/session", "GET /api/guest/dates", "GET /api/profile", "PATCH /api/profile", "PATCH /api/profile/start-view", "GET /api/email/preferences", "PATCH /api/email/preferences", "POST /api/password", "POST /api/logout"]);
  const guestMayUse = (method, route) => GUEST_REQUESTS.has(`${method} ${route}`) || (method === "DELETE" && /^\/api\/games\/\d+\/entry$/.test(route));
  function admin(user) { if (user.role !== "admin") throw new HttpError(403, "Administrator access required."); }
  const handleDocuments = createDocumentHandler({ db, authenticate: auth });
  const handleSlides = createSlideHandler({ db, authenticate: auth });
  const handleCards = createCardHandler({ db, authenticate: auth });
  function gameName(value = "") {
    if (typeof value !== "string" || value.trim().length > 80)
      throw new HttpError(400, "Game name must be text of at most 80 characters.");
    return value.trim();
  }
  function game(id) {
    const row = db.prepare("SELECT * FROM games WHERE id=?").get(id);
    if (!row) throw new HttpError(404, "Playing date not found.");
    if (row.date < today()) throw new HttpError(409, "Registration for this date is closed.");
    return row;
  }
  function gameDateTime(date, time) {
    const parsed = typeof date === "string" ? new Date(`${date}T12:00:00Z`) : new Date(NaN);
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date ||
        date < today() || typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
      throw new HttpError(400, "Choose a current or future date and a valid time.");
  }
  // Guests are allowed by default; a game that excludes them is flagged in the metadata table.
  // Calendar export and subscription feed. Dates marked Unavailable are not games and are never listed.
  const FEED_PAST_DAYS = 30;
  const daysBefore = (date, days) => new Date(Date.parse(`${date}T12:00:00Z`) - days * 86400000).toISOString().slice(0, 10);
  const feedKey = hash => `feed:${hash}`, feedMemberKey = id => `feed-member:${id}`;
  function revokeFeed(memberId) {
    const current = db.prepare("SELECT value FROM metadata WHERE key=?").get(feedMemberKey(memberId));
    if (current) db.prepare("DELETE FROM metadata WHERE key IN (?,?)").run(feedKey(current.value), feedMemberKey(memberId));
  }
  function calendarGames(memberId, from) {
    return db.prepare(`SELECT g.id,g.date,g.time,g.name,g.acbl_game_type,p.name AS partnerName FROM games g JOIN entries e ON e.game_id=g.id LEFT JOIN members p ON p.id=e.partner_id WHERE e.member_id=? AND g.date>=? ORDER BY g.date,g.time,g.id`)
      .all(memberId, from).filter(row => wildcardType(row.partnerName) !== "unavailable")
      .map(({ partnerName, acbl_game_type, ...game }) => ({ ...game, name: game.name ? gameTitle({ name: game.name, acbl_game_type }, "") : "",
        directing: wildcardType(partnerName) === "director", standby: wildcardType(partnerName) === "standby",
        partner: partnerName && !wildcardType(partnerName) ? partnerName : wildcardType(partnerName) === "guest" ? "Guest" : "" }));
  }
  const noGuestKey = id => `no-guests:${id}`;
  const noGuestGames = () => new Set(db.prepare("SELECT key FROM metadata WHERE key LIKE 'no-guests:%'").all().map(row => Number(row.key.slice(10))));
  const guestsAllowed = id => !db.prepare("SELECT 1 FROM metadata WHERE key=?").get(noGuestKey(id));
  const setGuestsAllowed = (id, allowed) => allowed
    ? db.prepare("DELETE FROM metadata WHERE key=?").run(noGuestKey(id))
    : db.prepare("INSERT OR REPLACE INTO metadata(key,value) VALUES(?,'1')").run(noGuestKey(id));
  // Online games are flagged the same way; the default is off.
  const onlineGames = () => new Set(db.prepare("SELECT key FROM metadata WHERE key LIKE 'online:%'").all().map(row => Number(row.key.slice(7))));
  const isOnline = id => !!db.prepare("SELECT 1 FROM metadata WHERE key=?").get(`online:${id}`);
  const setOnline = (id, online) => online
    ? db.prepare("INSERT OR REPLACE INTO metadata(key,value) VALUES(?,'1')").run(`online:${id}`)
    : db.prepare("DELETE FROM metadata WHERE key=?").run(`online:${id}`);
  const guestIds = () => wildcardMembers().filter(w => wildcardType(w.name) === "guest").map(w => w.id);
  // Pairings with a guest on one game: the shared -Guest- placeholder or a named guest account.
  function guestPairCount(gameId) {
    const ids = guestIds();
    return db.prepare(`SELECT count(*) AS n FROM entries e WHERE e.game_id=? AND e.partner_id IS NOT NULL AND
      (e.partner_id IN (${ids.map(() => "?").join(",")}) OR EXISTS(SELECT 1 FROM guest_accounts g WHERE g.member_id=e.member_id))`).get(gameId, ...ids).n;
  }
  function gamePlan(id) {
    const current = { ...game(id), guests_allowed: guestsAllowed(id), online: isOnline(id) };
    const entries = db.prepare("SELECT * FROM entries WHERE game_id=? ORDER BY member_id").all(id);
    const teams = db.prepare("SELECT * FROM team_members WHERE game_id=? ORDER BY member_id").all(id);
    const registrationCount = entries.filter(entry => {
      const member = db.prepare("SELECT name FROM members WHERE id=?").get(entry.member_id);
      return member && !wildcardType(member.name);
    }).length;
    return {
      game: current, registrationCount, guestPairCount: guestPairCount(id), teamCount: new Set(teams.map(row => row.team_id)).size,
      revision: hashToken(JSON.stringify({ today: today(), game: current, entries, teams }))
    };
  }
  function schedulingSnapshot(gameId) {
    return {
      entries: db.prepare("SELECT * FROM entries WHERE game_id=? ORDER BY member_id").all(gameId),
      teams: db.prepare("SELECT * FROM team_members WHERE game_id=? ORDER BY member_id").all(gameId)
    };
  }
  function schedulingTarget(req, body, gameId) {
    const actor = auth(req);
    if (body.memberId === undefined) return { target: actor, actor };
    admin(actor);
    if (!Number.isSafeInteger(body.memberId) || body.memberId <= 0)
      throw new HttpError(400, "Choose a valid member to act for.");
    const target = db.prepare("SELECT id,name,active FROM members WHERE id=?").get(body.memberId);
    if (!target || target.active !== 1 || wildcardType(target.name))
      throw new HttpError(409, "That member is no longer available to act for. Return to Myself or choose another active member.");
    if (body.confirm !== true) throw new HttpError(400, "Confirm the scheduling action for the selected member.");
    const plan = gamePlan(gameId);
    if (body.revision !== plan.revision)
      throw new HttpError(409, "This game or its registrations changed. Refresh the calendar and review the action again.");
    return { actor, target, date: plan.game.date, before: schedulingSnapshot(gameId) };
  }
  function profileTarget(actor, memberId) {
    if (memberId === undefined || memberId === null || memberId === actor.id) {
      const self = db.prepare("SELECT id,name,email FROM members WHERE id=?").get(actor.id);
      return { ...self, delegated: false };
    }
    admin(actor);
    if (!Number.isSafeInteger(memberId) || memberId <= 0) throw new HttpError(400, "Choose a valid member.");
    const target = db.prepare("SELECT id,name,email,active FROM members WHERE id=?").get(memberId);
    if (!target || target.active !== 1 || wildcardType(target.name))
      throw new HttpError(409, "That member is no longer available. Choose another active member.");
    return { id: target.id, name: target.name, email: target.email, delegated: true };
  }
  function auditScheduling(context, gameId, action) {
    if (!context.before) return;
    db.prepare("INSERT INTO registration_audit(created_at,actor_id,actor_name,target_id,target_name,game_id,game_date,action,before_json,after_json) VALUES(?,?,?,?,?,?,?,?,?,?)")
      .run(new Date().toISOString(), context.actor.id, context.actor.name, context.target.id, context.target.name,
        gameId, context.date, action, JSON.stringify(context.before), JSON.stringify(schedulingSnapshot(gameId)));
  }
  // Remove a member's entry for a game, together with legacy placeholder rows pointing back at them,
  // and let any partner go back to looking for a partner.
  function removeEntryRows(gameId, memberId) {
    const markerIds = wildcardMembers().map(w => w.id);
    if (markerIds.length)
      db.prepare(`DELETE FROM entries WHERE game_id=? AND member_id IN (${markerIds.map(() => "?").join(",")}) AND partner_id=?`).run(gameId, ...markerIds, memberId);
    db.prepare("UPDATE entries SET partner_id=NULL WHERE game_id=? AND partner_id=?").run(gameId, memberId);
    db.prepare("DELETE FROM entries WHERE game_id=? AND member_id=?").run(gameId, memberId);
  }
  function completePair(gameId, memberId) {
    const row = db.prepare("SELECT partner_id FROM entries WHERE game_id=? AND member_id=?").get(gameId, memberId);
    if (!row?.partner_id) throw new HttpError(409, "Both pairs must be fully registered. Refresh the calendar and try again.");
    const partner = db.prepare("SELECT name,active FROM members WHERE id=?").get(row.partner_id);
    const type = partner ? wildcardType(partner.name) : null;
    if (type) {
      // A guest placeholder completes a playing pair without a reciprocal row;
      // all other placeholders are member states, not complete pairs.
      if (type === "director") throw new HttpError(409, "Directors do not count as players on a team.");
      if (type !== "guest") throw new HttpError(409, "Unavailable and standby members cannot form teams.");
      if (partner.active !== 1) throw new HttpError(409, "A member is no longer active. Refresh the calendar and choose another pair.");
      return [memberId, row.partner_id];
    }
    const partnerRow = db.prepare("SELECT partner_id FROM entries WHERE game_id=? AND member_id=?").get(gameId, row.partner_id);
    if (!partnerRow || partnerRow.partner_id !== memberId)
      throw new HttpError(409, "Both pairs must be fully registered. Refresh the calendar and try again.");
    if (db.prepare("SELECT count(*) AS n FROM members WHERE id IN (?,?) AND active=1").get(memberId, row.partner_id).n !== 2)
      throw new HttpError(409, "A member is no longer active. Refresh the calendar and choose another pair.");
    return [memberId, row.partner_id];
  }
  function deactivationPlan(id) {
    const member = db.prepare("SELECT id,name,email,role,active FROM members WHERE id=?").get(id);
    if (!member) throw new HttpError(404, "Member not found.");
    const date = today();
    const games = db.prepare("SELECT DISTINCT g.id,g.date,g.name,g.time FROM games g JOIN entries e ON e.game_id=g.id WHERE (e.member_id=? OR e.partner_id=?) AND g.date>=? ORDER BY g.date,g.id").all(id, id, date);
    const entries = db.prepare("SELECT e.* FROM entries e JOIN games g ON g.id=e.game_id WHERE g.date>=? AND (e.member_id=? OR e.partner_id=?) ORDER BY e.game_id,e.member_id").all(date, id, id);
    const teams = db.prepare("SELECT DISTINCT t.* FROM team_members t JOIN team_members a ON a.game_id=t.game_id AND a.team_id=t.team_id JOIN entries e ON e.game_id=a.game_id AND e.member_id=a.member_id JOIN games g ON g.id=e.game_id WHERE g.date>=? AND (e.member_id=? OR e.partner_id=?) ORDER BY t.game_id,t.team_id,t.member_id").all(date, id, id);
    const canDeactivate = member.active === 1 && !(member.role === "admin" && db.prepare("SELECT count(*) AS n FROM members WHERE role='admin' AND active=1").get().n <= 1);
    const isWildcard = !!wildcardType(member.name);
    const assignmentCount = isWildcard
      ? db.prepare("SELECT count(*) AS n FROM entries WHERE partner_id=? AND game_id IN (SELECT id FROM games WHERE date>=?)").get(id, date).n
      : null;
    const affectedGames = isWildcard
      ? db.prepare("SELECT count(DISTINCT game_id) AS n FROM entries WHERE partner_id=? AND game_id IN (SELECT id FROM games WHERE date>=?)").get(id, date).n
      : null;
    return { member, games, today: date, registrationCount: games.length, assignmentCount, isWildcard, affectedGames,
      teamCount: new Set(teams.map(t => `${t.game_id}:${t.team_id}`)).size, canDeactivate,
      revision: hashToken(JSON.stringify({ member, date, games, entries, teams })) };
  }
  // Every API route: methods, path (string or RegExp), whether sign-in is required, and the handler.
  // Handlers receive the request context; regex routes also receive the match.
  const ROUTES = [
    { methods: ["GET"], path: "/api/version", public: true, run: async ({ req, res, url, route, body, user, reply, match }) => {
      return reply(200, { version: VERSION, startedAt: SERVER_STARTED_AT });
    } },
    { methods: ["GET"], path: "/api/config", public: true, run: async ({ req, res, url, route, body, user, reply, match }) => {
      return reply(200, { preview, today: today(), version: VERSION, rememberDevice: !preview });
    } },
    { methods: ["POST"], path: "/api/login", public: true, run: async ({ req, res, url, route, body, user, reply, match }) => {
      limit(req);
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      if (body.rememberDevice !== undefined && typeof body.rememberDevice !== "boolean")
        throw new HttpError(400, "Choose whether to remember this device.");
      const remembered = !preview && body.rememberDevice === true;
      if (password.length > 128 || email.length > 180) throw new HttpError(400, "Invalid email or password.");
      const member = db.prepare("SELECT * FROM members WHERE email=?").get(email);
      const valid = passwordMatches(password, member?.password || dummy);
      if (!member || !valid || member.active !== 1) throw new HttpError(401, "Email or password is incorrect.");
      const result = transaction(db, () => {
        const current = db.prepare("SELECT * FROM members WHERE id=?").get(member.id);
        if (!current || current.password !== member.password) throw new HttpError(401, "Email or password is incorrect.");
        const old = cookieToken(req);
        if (old) db.prepare("DELETE FROM sessions WHERE hash=?").run(hashToken(old));
        const created = session(current, remembered);
        db.prepare("INSERT INTO login_history(created_at,member_id,member_name,member_email,remembered) VALUES(?,?,?,?,?)")
            .run(new Date().toISOString(), current.id, current.name, current.email, remembered ? 1 : 0);
        return created;
      });
      if (!preview) res.setHeader("Set-Cookie", cookieHeader(remembered ? result.token : ""));
      // Remembered credentials stay HttpOnly, never in JS or persistent storage.
      const startView = readStartView(db, member.id);
      return reply(200, remembered
        ? { member: result.member, startView, remembered: true, csrfToken: csrfToken(result.token) }
        : { ...result, startView, remembered: false });
    } },
    { methods: ["POST"], path: "/api/preview", public: true, run: async ({ req, res, url, route, body, user, reply, match }) => {
      if (!preview) throw new HttpError(404, "Not found.");
      limit(req);
      const email = body.role === "admin" ? "admin@preview.invalid" : body.role === "guest" ? "guest@preview.invalid" : "member@preview.invalid";
      if (body.role === "guest") transaction(db, () => previewGuest(db, today()));
      return reply(200, transaction(db, () => {
        const member = db.prepare("SELECT * FROM members WHERE email=?").get(email);
        return { ...session(member), startView: readStartView(db, member.id) };
      }));
    } },
    { methods: ["POST"], path: "/api/email/opt-out", public: true, run: async ({ req, res, url, route, body, user, reply, match }) => {
      limit(req);
      if (!/^[a-f0-9]{64}$/.test(body.token || "")) throw new HttpError(400, "This email link is invalid.");
      transaction(db, () => {
        const pref = db.prepare("SELECT member_id FROM notification_preferences WHERE token=?").get(body.token);
        if (!pref) throw new HttpError(410, "This email link is no longer valid. Sign in to change Email notifications.");
        setPreference(db, pref.member_id, false);
      });
      return reply(200, { ok: true });
    } },
    { methods: ["GET"], path: "/api/session", run: async ({ req, res, url, route, body, user, reply, match }) => {
      return reply(200, { member: user, startView: readStartView(db, user.id), remembered: cookieAuth(req),
        ...(cookieAuth(req) ? { csrfToken: csrfToken(requestToken(req)) } : {}) });
    } },
    { methods: ["GET", "PATCH"], path: "/api/email/preferences", run: async ({ req, res, url, route, body, user, reply, match }) => {
      const enabled = transaction(db, () => {
        const actor = auth(req);
        const target = profileTarget(actor, body.memberId);
        if (req.method === "PATCH") {
          if (typeof body.enabled !== "boolean") throw new HttpError(400, "Choose whether to receive email notifications.");
          setPreference(db, target.id, body.enabled);
          if (target.delegated) auditProfile(db, actor, target, "email-preferences", body.enabled ? "on" : "off");
        }
        return !!preference(db, target.id).enabled;
      });
      return reply(200, { enabled });
    } },
    { methods: ["GET", "PATCH"], path: "/api/profile", run: async ({ req, res, url, route, body, user, reply, match }) => {
      const requested = req.method === "GET"
        ? (url.searchParams.get("memberId") ? Number(url.searchParams.get("memberId")) : undefined) : body.memberId;
      const result = transaction(db, () => {
        const actor = auth(req);
        const target = profileTarget(actor, requested);
        if (req.method === "PATCH") {
          const changed = saveContact(db, target.id, validateContact(body));
          if (target.delegated && changed.length) auditProfile(db, actor, target, "contact-details", changed.join(", "));
        }
        return { member: { id: target.id, name: target.name, email: target.email }, delegated: target.delegated,
          contact: readContact(db, target.id), emailEnabled: !!preference(db, target.id).enabled,
          ...(target.delegated ? {} : { startView: readStartView(db, target.id) }) };
      });
      return reply(200, result);
    } },
    // Each person chooses only their own start view, so there is no memberId here.
    { methods: ["PATCH"], path: "/api/profile/start-view", run: async ({ req, body, reply }) => reply(200, { startView: transaction(db, () => saveStartView(db, auth(req), body.view)) }) },
    // Guest accounts: members invite them by email; the emailed link opens the registration page.
    { methods: ["GET"], path: "/api/guests", run: async ({ user, reply }) => reply(200, { guests: listGuests(db, user, today()) }) },
    { methods: ["POST"], path: "/api/guests", run: async ({ req, body, user, reply }) => {
      return reply(200, inviteGuest(db, { actor: user, body, today: today(), guestsAllowed }));
    } },
    { methods: ["POST"], path: /^\/api\/guests\/(\d+)\/resend$/, run: async ({ match, user, reply }) => reply(200, resendInvite(db, { actor: user, guestId: Number(match[1]) })) },
    { methods: ["POST"], path: /^\/api\/guests\/(\d+)\/promote$/, run: async ({ body, match, user, reply }) => {
      admin(user);
      if (body.confirm !== true) throw new HttpError(400, "Confirm making this guest a member.");
      return reply(200, promoteGuest(db, user, Number(match[1])));
    } },
    { methods: ["POST"], path: /^\/api\/members\/(\d+)\/reactivate$/, run: async ({ body, match, user, reply }) => {
      admin(user);
      if (body.confirm !== true) throw new HttpError(400, "Confirm reactivating this person as a guest.");
      return reply(200, reactivateAsGuest(db, user, Number(match[1])));
    } },
    { methods: ["GET"], path: "/api/guest/dates", run: async ({ user, reply }) => reply(200, { dates: guestDates(db, user.id, today()) }) },
    { methods: ["GET"], path: "/api/guest-invite", public: true, run: async ({ req, url, reply }) => {
      limit(req);
      return reply(200, inviteInfo(db, url.searchParams.get("token") || ""));
    } },
    { methods: ["POST"], path: "/api/guest-invite", public: true, run: async ({ req, res, body, reply }) => {
      limit(req);
      const member = acceptInvite(db, body);
      const result = transaction(db, () => {
        const old = cookieToken(req);
        if (old) db.prepare("DELETE FROM sessions WHERE hash=?").run(hashToken(old));
        db.prepare("INSERT INTO login_history(created_at,member_id,member_name,member_email,remembered) VALUES(?,?,?,?,0)").run(new Date().toISOString(), member.id, member.name, member.email);
        return session(member, false);
      });
      if (!preview) res.setHeader("Set-Cookie", cookieHeader(""));
      return reply(200, { ...result, remembered: false });
    } },
    { methods: ["GET"], path: "/api/roster", run: async ({ req, res, url, route, body, user, reply, match }) => {
      // Any signed-in member may read the active roster; inactive members are administrator-only.
      return reply(200, { members: rosterRows(db, user.role === "admin" && url.searchParams.get("inactive") === "1"), generatedAt: new Date().toISOString(), printedBy: user.name });
    } },
    { methods: ["GET"], path: "/api/partnerships", run: async ({ req, res, url, route, body, user, reply, match }) => {
      // Anonymous: any signed-in member (guests are blocked by the guest allowlist) sees dots and lines, never names.
      return reply(200, partnershipGraph(db, today(), user.id));
    } },
    { methods: ["GET"], path: "/api/reports", run: async ({ req, res, url, route, body, user, reply, match }) => {
      admin(user);
      const days = reportDays(url.searchParams.get("days"));
      if (days === null) throw new HttpError(400, "Choose a number of days between 1 and 99999.");
      const date = today();
      return reply(200, { today: date, pairFrequency: pairFrequency(db, date), logins: loginReport(db, days), neverLoggedIn: neverLoggedIn(db), roleChanges: roleChanges(db), actingActivity: actingActivity(db) });
    } },
    { methods: ["GET"], path: "/api/members/manage", run: async ({ req, res, url, route, body, user, reply, match }) => {
      admin(user);
      return reply(200, { members: db.prepare("SELECT m.id,m.name,m.email,CASE WHEN g.member_id IS NOT NULL THEN 'guest' ELSE m.role END AS role,m.active,g.activated_at IS NULL AND g.member_id IS NOT NULL AS pending FROM members m LEFT JOIN guest_accounts g ON g.member_id=m.id ORDER BY m.active DESC,m.name,m.email").all()
        .map(row => ({ ...row, pending: !!row.pending })) });
    } },
    { methods: ["POST"], path: /^\/api\/members\/(\d+)\/password$/, run: async ({ req, res, url, route, body, user, reply, match }) => {
      admin(user);
      const id = Number(match[1]);
      if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(400, "Choose a valid member.");
      if (id === user.id) throw new HttpError(400, "Use Change password for your own account.");
      const target = db.prepare("SELECT id,name,active FROM members WHERE id=?").get(id);
      if (!target) throw new HttpError(404, "Member not found.");
      if (target.active !== 1 || wildcardType(target.name))
        throw new HttpError(400, "Choose an active member, not a placeholder account.");
      const { currentPassword, newPassword, confirmPassword } = body;
      if (body.confirm !== true) throw new HttpError(400, "Confirm the selected member's password reset.");
      if (typeof currentPassword !== "string" || currentPassword.length < 1 || currentPassword.length > 128)
        throw new HttpError(400, "Enter your administrator password.");
      if (typeof newPassword !== "string" || newPassword.length < 12 || newPassword.length > 128)
        throw new HttpError(400, "Use a new password of 12 to 128 characters.");
      if (typeof confirmPassword !== "string" || confirmPassword !== newPassword)
        throw new HttpError(400, "The new passwords do not match.");
      passwordLimit(user.id);
      const actorPassword = db.prepare("SELECT password FROM members WHERE id=?").get(user.id)?.password;
      if (!actorPassword || !passwordMatches(currentPassword, actorPassword))
        throw new HttpError(400, "Your administrator password is incorrect.");
      const replacement = passwordHash(newPassword);
      transaction(db, () => {
        // Recheck identity, role, credentials and target status under the lock.
        const actor = auth(req); admin(actor);
        if (db.prepare("SELECT password FROM members WHERE id=?").get(actor.id)?.password !== actorPassword)
          throw new HttpError(409, "Your account changed. Please sign in again before retrying.");
        const current = db.prepare("SELECT name,active FROM members WHERE id=?").get(id);
        if (!current || current.active !== 1 || wildcardType(current.name))
          throw new HttpError(409, "This member changed. Close the form and select the member again.");
        db.prepare("UPDATE members SET password=? WHERE id=?").run(replacement, id);
        db.prepare("DELETE FROM sessions WHERE member_id=?").run(id); revokeFeed(id);
        db.prepare("DELETE FROM guest_invites WHERE member_id=? AND used_at IS NULL").run(id);
        auditProfile(db, actor, { id, name: current.name }, "password-reset");
      });
      passwordAttempts.delete(user.id);
      return reply(200, { ok: true });
    } },
    // Promote or demote an administrator. Self-demotion and removing the last other active administrator are refused.
    { methods: ["POST"], path: /^\/api\/members\/(\d+)\/role$/, run: async ({ req, res, url, route, body, user, reply, match }) => {
      admin(user);
      const id = Number(match[1]);
      if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(400, "Choose a valid member.");
      if (body.role !== "admin" && body.role !== "member") throw new HttpError(400, "Choose administrator or member.");
      if (body.confirm !== true) throw new HttpError(400, "Confirm the change in administrator access.");
      const result = transaction(db, () => {
        const actor = auth(req); admin(actor);
        const target = db.prepare("SELECT id,name,email,role,active FROM members WHERE id=?").get(id);
        if (!target) throw new HttpError(404, "Member not found.");
        if (wildcardType(target.name)) throw new HttpError(400, "Choose a real member, not a placeholder account.");
        if (isGuest(db, id)) throw new HttpError(409, "This account is a guest. Make the guest a member first.");
        if (target.active !== 1) throw new HttpError(409, "This account is inactive. Role changes apply to active members only.");
        if (target.role === body.role) return { ok: true, unchanged: true, name: target.name, role: target.role };
        if (body.role === "member") {
          if (id === actor.id) throw new HttpError(409, "You cannot remove your own administrator access. Ask another administrator.");
          const others = db.prepare("SELECT name FROM members WHERE active=1 AND role='admin' AND id<>?").all(id).filter(m => !wildcardType(m.name));
          if (!others.length) throw new HttpError(409, "You cannot remove the last active administrator.");
        }
        db.prepare("UPDATE members SET role=? WHERE id=?").run(body.role, id);
        // The role is read from the account on every request, so promotion applies at once; a demoted member is signed out.
        if (body.role === "member") db.prepare("DELETE FROM sessions WHERE member_id=?").run(id);
        auditRole(db, actor, target, body.role === "admin" ? "promoted" : "demoted");
        return { ok: true, name: target.name, role: body.role };
      });
      return reply(200, result);
    } },
    { methods: ["GET", "POST"], path: /^\/api\/members\/(\d+)\/deactivate$/, run: async ({ req, res, url, route, body, user, reply, match }) => {
      admin(user);
      const id = Number(match[1]);
      if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(400, "Choose a valid member.");
      if (req.method === "GET") return reply(200, transaction(db, () => { admin(auth(req)); return deactivationPlan(id); }));
      if (body.confirm !== true || typeof body.revision !== "string" || !/^[a-f0-9]{64}$/.test(body.revision))
        throw new HttpError(400, "Review the member and confirm deactivation first.");
      const result = transaction(db, () => {
        const actor = auth(req); admin(actor);
        const plan = deactivationPlan(id);
        if (plan.member.active === 0) return { ok: true, alreadyInactive: true, self: id === actor.id };
        if (!plan.canDeactivate) throw new HttpError(409, "You cannot deactivate the last active administrator.");
        if (plan.revision !== body.revision) throw new HttpError(409, "This member or their registrations changed. Review deactivation again.");
        const notificationSnapshots = plan.games.map(game => ({ game, before: entrySnapshot(db, game.id) }));
        // Remove future relationships before changing status. Existing team
        // triggers dissolve affected teams, leaving unaffected pairs intact.
        db.prepare("UPDATE entries SET partner_id=NULL WHERE partner_id=? AND game_id IN (SELECT id FROM games WHERE date>=?)").run(id, plan.today);
        db.prepare("DELETE FROM entries WHERE member_id=? AND game_id IN (SELECT id FROM games WHERE date>=?)").run(id, plan.today);
        db.prepare("UPDATE members SET active=0,deactivated_at=?,deactivated_by=? WHERE id=?")
          .run(new Date().toISOString(), actor.id, id);
        db.prepare("DELETE FROM sessions WHERE member_id=?").run(id); revokeFeed(id);
        for (const snapshot of notificationSnapshots)
          queueChanges(db, { ...snapshot, after: entrySnapshot(db, snapshot.game.id), actor });
        return { ok: true, self: id === actor.id, registrationCount: plan.registrationCount, teamCount: plan.teamCount };
      });
      if (result.self) res.setHeader("Set-Cookie", cookieHeader());
      return reply(200, result);
    } },
    { methods: ["GET"], path: "/api/calendar/export.ics", run: async ({ req, res, url, route, body, user, reply, match }) => {
      const games = calendarGames(user.id, today());
      if (!games.length) throw new HttpError(404, "You have no registered games for today or later to export.");
      res.writeHead(200, {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'attachment; filename="cabc-my-games.ics"',
        "Cache-Control": "private, no-store"
      });
      res.end(registeredGamesCalendar(games));
      return;
    } },
    // Private subscription link: the secret in the path is the credential, so only its hash is stored.
    { methods: ["GET"], path: /^\/api\/calendar\/feed\/([a-f0-9]{64})\.ics$/, public: true, run: async ({ req, res, match }) => {
      const found = db.prepare("SELECT value FROM metadata WHERE key=?").get(feedKey(hashToken(match[1])));
      const member = found && db.prepare("SELECT id,name,active FROM members WHERE id=?").get(Number(found.value));
      if (!member || member.active !== 1 || wildcardType(member.name)) throw new HttpError(404, "This calendar link is not valid.");
      res.writeHead(200, { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, no-store" });
      res.end(registeredGamesCalendar(calendarGames(member.id, daysBefore(today(), FEED_PAST_DAYS)), new Date(), { refresh: true }));
      return;
    } },
    { methods: ["GET", "POST", "DELETE"], path: "/api/calendar/feed", run: async ({ req, res, url, route, body, user, reply, match }) => {
      if (req.method === "GET") return reply(200, { active: !!db.prepare("SELECT 1 FROM metadata WHERE key=?").get(feedMemberKey(user.id)) });
      if (req.method === "DELETE") { revokeFeed(user.id); return reply(200, { active: false }); }
      // Creating a link replaces any earlier one, which stops working at once.
      const secret = randomBytes(32).toString("hex");
      transaction(db, () => {
        revokeFeed(user.id);
        db.prepare("INSERT INTO metadata VALUES(?,?)").run(feedKey(hashToken(secret)), String(user.id));
        db.prepare("INSERT INTO metadata VALUES(?,?)").run(feedMemberKey(user.id), hashToken(secret));
      });
      return reply(200, { active: true, path: `/api/calendar/feed/${secret}.ics` });
    } },
    // About page text: public to read, administrators edit it. Stored in the metadata table (no schema change);
    // each save or reset is recorded as "about-audit:<time>:<random>".
    { methods: ["GET"], path: "/api/about", public: true, run: async ({ reply }) => {
      return reply(200, { text: db.prepare("SELECT value FROM metadata WHERE key='about:text'").get()?.value ?? null });
    } },
    { methods: ["POST"], path: "/api/about", run: async ({ req, body, user, reply }) => {
      admin(user);
      const reset = body.reset === true;
      if (!reset && (typeof body.text !== "string" || !body.text.trim() || body.text.length > 6000))
        throw new HttpError(400, "Enter the About text, up to 6000 characters.");
      transaction(db, () => {
        const actor = auth(req); admin(actor);
        if (reset) db.prepare("DELETE FROM metadata WHERE key='about:text'").run();
        else db.prepare("INSERT INTO metadata VALUES('about:text',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(body.text.replace(/\r\n?/g, "\n"));
        const at = new Date().toISOString();
        db.prepare("INSERT INTO metadata VALUES(?,?)").run(`about-audit:${at}:${randomBytes(4).toString("hex")}`,
          JSON.stringify({ at, action: reset ? "reset" : "edited", actorId: actor.id, actor: actor.name }));
      });
      return reply(200, { ok: true, text: reset ? null : body.text.replace(/\r\n?/g, "\n") });
    } },
    { methods: ["POST"], path: "/api/password", run: async ({ req, res, url, route, body, user, reply, match }) => {
      const { currentPassword, newPassword, confirmPassword } = body;
      if (typeof currentPassword !== "string" || currentPassword.length < 1 || currentPassword.length > 128)
        throw new HttpError(400, "Enter your current password.");
      if (typeof newPassword !== "string" || newPassword.length < 12 || newPassword.length > 128)
        throw new HttpError(400, "Use a new password of 12 to 128 characters.");
      if (typeof confirmPassword !== "string" || confirmPassword !== newPassword)
        throw new HttpError(400, "The new passwords do not match.");
      if (newPassword === currentPassword)
        throw new HttpError(400, "Choose a new password different from your current password.");
      passwordLimit(user.id);
      const member = db.prepare("SELECT password FROM members WHERE id=?").get(user.id);
      if (!member || !passwordMatches(currentPassword, member.password))
        throw new HttpError(400, "Your current password is incorrect.");
      const replacement = passwordHash(newPassword);
      transaction(db, () => {
        // Recheck the session and old hash under the write lock: another process
        // may have reset the password while this request was being verified.
        auth(req);
        const changed = db.prepare("UPDATE members SET password=? WHERE id=? AND password=?")
          .run(replacement, user.id, member.password);
        if (changed.changes !== 1)
          throw new HttpError(409, "Your account changed. Please sign in again before retrying.");
        db.prepare("DELETE FROM sessions WHERE member_id=?").run(user.id); revokeFeed(user.id);
      });
      passwordAttempts.delete(user.id);
      res.setHeader("Set-Cookie", cookieHeader());
      return reply(200, { ok: true });
    } },
    { methods: ["POST"], path: "/api/logout", run: async ({ req, res, url, route, body, user, reply, match }) => {
      transaction(db, () => {
        auth(req);
        for (const token of new Set([requestToken(req), cookieToken(req)].filter(Boolean)))
          db.prepare("DELETE FROM sessions WHERE hash=?").run(hashToken(token));
      });
      res.setHeader("Set-Cookie", cookieHeader());
      return reply(200, { ok: true });
    } },
    { methods: ["GET"], path: "/api/calendar", run: async ({ req, res, url, route, body, user, reply, match }) => {
      const requested = url.searchParams.get("month");
      if (requested !== null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(requested)) throw new HttpError(400, "Choose a valid month.");
      const currentDate = today();
      const months = db.prepare("SELECT DISTINCT substr(date,1,7) AS month FROM games WHERE date>=? ORDER BY month")
        .all(currentDate).map(row => row.month);
      const month = months.includes(requested) ? requested : (months[0] || null);
      const noGuests = noGuestGames(), onlineSet = onlineGames();
      const withOnline = rows => rows.map(row => ({ ...row, online: onlineSet.has(row.gameId) }));
      const games = (month ? db.prepare("SELECT * FROM games WHERE date LIKE ? ORDER BY date").all(`${month}-%`) : [])
        .map(row => ({ ...row, guests_allowed: !noGuests.has(row.id), online: onlineSet.has(row.id) }));
      const wildcardRows = wildcardMembers();
      const wildcardIdList = wildcardRows.map(row => row.id);
      const notWildcardOwned = wildcardIdList.length
        ? ` AND e.member_id NOT IN (${wildcardIdList.map(() => "?").join(",")})` : "";
      const entries = month ? db.prepare(`SELECT e.game_id,e.member_id,e.partner_id,m.name FROM entries e JOIN members m ON m.id=e.member_id JOIN games g ON g.id=e.game_id WHERE g.date LIKE ?${notWildcardOwned} ORDER BY m.name`)
        .all(`${month}-%`, ...wildcardIdList) : [];
      // Only names and IDs needed for partnership selection, never member emails.
      const members = db.prepare("SELECT m.id,m.name,m.active,EXISTS(SELECT 1 FROM guest_accounts g WHERE g.member_id=m.id) AS guest FROM members m ORDER BY m.name").all()
        .map(({ guest, ...row }) => guest ? { ...row, guest: true } : row);
      // Placeholder schedules cover every upcoming month, not just the displayed one.
      const wildcards = wildcardRows.map(row => ({
        id: row.id, name: row.name, type: wildcardType(row.name),
        schedule: withOnline(db.prepare(`SELECT g.id AS gameId,g.date,g.time,g.name AS gameName,g.event_type AS eventType,g.acbl_game_type,e.member_id AS memberId,m.name AS memberName FROM entries e JOIN games g ON g.id=e.game_id JOIN members m ON m.id=e.member_id WHERE e.partner_id=? AND g.date>=?${notWildcardOwned} ORDER BY g.date,g.time,g.id,m.name`)
          .all(row.id, currentDate, ...wildcardIdList))
      }));
      // Members get only their own assignments. Administrators can switch the
      // existing Acting for selector without another request or identity change.
      const memberAssignments = db.prepare(`SELECT g.id AS gameId,g.date,g.time,
        g.name AS gameName,g.event_type AS eventType,g.acbl_game_type,e.member_id AS memberId,
        e.partner_id AS partnerId,p.name AS partnerName,t.team_id AS teamId
        FROM entries e JOIN games g ON g.id=e.game_id
        LEFT JOIN members p ON p.id=e.partner_id
        LEFT JOIN team_members t ON t.game_id=e.game_id AND t.member_id=e.member_id
        WHERE g.date>=?${notWildcardOwned}${user.role === "admin" ? "" : " AND e.member_id=?"}
        ORDER BY g.date,g.time,g.id,e.member_id`)
        .all(currentDate, ...wildcardIdList, ...(user.role === "admin" ? [] : [user.id]));
      const assignments = withOnline(memberAssignments);
      // Every upcoming game, so the Open Dates view can list dates a member has not registered for.
      const upcomingGames = db.prepare("SELECT id AS gameId,date,time,name AS gameName,event_type AS eventType,acbl_game_type FROM games WHERE date>=? ORDER BY date,time,id").all(currentDate)
        .map(row => ({ ...row, guestsAllowed: !noGuests.has(row.gameId), online: onlineSet.has(row.gameId) }));
      // Who has any entry on each upcoming game (no partner details), so Open Dates can suggest partners with matching open dates.
      const upcomingEntries = db.prepare(`SELECT e.game_id AS gameId,e.member_id AS memberId FROM entries e JOIN games g ON g.id=e.game_id WHERE g.date>=?${notWildcardOwned}`)
        .all(currentDate, ...wildcardIdList);
      const teamRows = month ? db.prepare("SELECT t.game_id,t.team_id,t.member_id FROM team_members t JOIN games g ON g.id=t.game_id WHERE g.date LIKE ? ORDER BY t.team_id,t.member_id").all(`${month}-%`) : [];
      const groups = new Map();
      for (const row of teamRows) {
        const key = `${row.game_id}:${row.team_id}`;
        if (!groups.has(key)) groups.set(key, { id: row.team_id, game_id: row.game_id, memberIds: [] });
        groups.get(key).memberIds.push(row.member_id);
      }
      const registrationRevisions = user.role === "admin"
        ? Object.fromEntries(games.filter(g => g.date >= currentDate).map(g => [g.id, gamePlan(g.id).revision])) : undefined;
      return reply(200, { month, months, games, entries, members, teams: [...groups.values()], wildcards, memberAssignments: assignments, upcomingGames, upcomingEntries, user, today: currentDate, registrationRevisions });
    } },
    { methods: ["POST", "DELETE"], path: /^\/api\/games\/(\d+)\/team$/, run: async ({ req, res, url, route, body, user, reply, match }) => {
      const gameId = Number(match[1]);
      transaction(db, () => {
        const context = schedulingTarget(req, body, gameId);
        const user = context.target;
        if (game(gameId).event_type !== "teams") throw new HttpError(409, "This date is a pairs event, not a team event.");
        if (req.method === "DELETE") {
          if (typeof body.teamId !== "string") throw new HttpError(400, "Choose your current team.");
          const current = db.prepare("SELECT team_id FROM team_members WHERE game_id=? AND member_id=?").get(gameId, user.id);
          if (!current || current.team_id !== body.teamId)
            throw new HttpError(409, "Your team changed. Refresh the calendar and try again.");
          db.prepare("DELETE FROM team_members WHERE game_id=? AND team_id=?").run(gameId, current.team_id);
        } else {
          const { pairMemberId, pairPartnerId, ownPartnerId } = body;
          if (![pairMemberId, pairPartnerId, ownPartnerId].every(id => Number.isSafeInteger(id) && id > 0))
            throw new HttpError(400, "Choose an available registered pair.");
          const own = completePair(gameId, user.id);
          const other = completePair(gameId, pairMemberId);
          if (own[1] !== ownPartnerId || other[1] !== pairPartnerId)
            throw new HttpError(409, "A partnership changed. Refresh the calendar and choose again.");
          const ids = [...own, ...other];
          const markerIds = new Set(wildcardMembers().map(w => w.id));
          // Distinct real members are required; two members may each bring a guest
          // represented by the same placeholder.
          const realIds = ids.filter(id => !markerIds.has(id));
          if (new Set(realIds).size !== realIds.length) throw new HttpError(400, "Choose a different pair to form a four-person team.");
          const occupied = db.prepare("SELECT member_id FROM team_members WHERE game_id=? AND member_id IN (?,?,?,?)").all(gameId, ...ids);
          if (occupied.length) throw new HttpError(409, "One of these pairs is already on a team. Refresh the calendar and choose again.");
          const teamId = randomBytes(16).toString("hex");
          const insert = db.prepare("INSERT INTO team_members(game_id,member_id,team_id) VALUES(?,?,?)");
          for (const id of realIds) insert.run(gameId, id, teamId);
        }
        auditScheduling(context, gameId, req.method === "DELETE" ? "leave-team" : "form-team");
      });
      return reply(200, { ok: true });
    } },
    { methods: ["GET", "PATCH", "DELETE"], path: /^\/api\/games\/(\d+)\/manage$/, run: async ({ req, res, url, route, body, user, reply, match }) => {
      admin(user);
      const id = Number(match[1]);
      if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(400, "Invalid game.");
      const result = transaction(db, () => {
        admin(auth(req));
        const plan = gamePlan(id);
        if (req.method === "GET") return plan;
        if (typeof body.revision !== "string" || body.revision !== plan.revision)
          throw new HttpError(409, "This game or its registrations changed. Close this dialog and reopen it to review the latest game.");
        if (req.method === "DELETE") {
          if (body.confirm !== true) throw new HttpError(400, "Confirm deletion of this game.");
          const before = entrySnapshot(db, id);
          db.prepare("DELETE FROM team_members WHERE game_id=?").run(id);
          db.prepare("DELETE FROM entries WHERE game_id=?").run(id);
          db.prepare("DELETE FROM games WHERE id=?").run(id);
          setGuestsAllowed(id, true); setOnline(id, false);
          queueChanges(db, { game: plan.game, before, after: [], actor: user, cancelledGame: true });
          return { id, deleted: true };
        }
        const name = gameName(body.name);
        gameDateTime(body.date, body.time);
        if (body.eventType !== undefined && body.eventType !== plan.game.event_type)
          throw new HttpError(400, "Event type cannot be changed. Create a new game instead.");
        if (db.prepare("SELECT id FROM games WHERE date=? AND id<>?").get(body.date, id))
          throw new HttpError(409, "This playing date already exists.");
        if (body.guestsAllowed !== undefined && typeof body.guestsAllowed !== "boolean") throw new HttpError(400, "Choose whether guests are allowed.");
        if (body.online !== undefined && typeof body.online !== "boolean") throw new HttpError(400, "Choose whether this is an online game.");
        const online = body.online === undefined ? plan.game.online : body.online;
        if (online !== plan.game.online) setOnline(id, online);
        const allowGuests = body.guestsAllowed === undefined ? plan.game.guests_allowed : body.guestsAllowed;
        let gameType = plan.game.acbl_game_type;
        if (body.gameType !== undefined && body.gameType !== gameType) gameType = cleanGameType(body.gameType);
        db.prepare("UPDATE games SET name=?,date=?,time=?,acbl_game_type=? WHERE id=?").run(name, body.date, body.time, gameType, id);
        // Excluding guests only stops new registrations. Existing pairings stay, including administrator exceptions.
        if (allowGuests !== plan.game.guests_allowed) setGuestsAllowed(id, allowGuests);
        return { id, online, guestsAllowed: allowGuests, name, date: body.date, time: body.time, eventType: plan.game.event_type, gameType };
      });
      return reply(200, result);
    } },
    { methods: ["POST"], path: /^\/api\/games\/(\d+)\/name$/, run: async ({ req, res, url, route, body, user, reply, match }) => {
      admin(user);
      const name = gameName(body.name);
      const row = transaction(db, () => {
        admin(auth(req));
        const current = game(Number(match[1]));
        db.prepare("UPDATE games SET name=? WHERE id=?").run(name, current.id);
        return current;
      });
      return reply(200, { id: row.id, name });
    } },
    { methods: ["POST"], path: /^\/api\/games\/(\d+)\/entry$/, run: async ({ req, res, url, route, body, user, reply, match }) => {
      const gameId = Number(match[1]);
      const partner = body.partnerId === null ? null : Number(body.partnerId);
      if (partner !== null && (!Number.isSafeInteger(partner) || partner <= 0))
        throw new HttpError(400, "Choose a different available member.");
      transaction(db, () => {
        const context = schedulingTarget(req, body, gameId);
        const user = context.target;
        if (partner === user.id) throw new HttpError(400, "Choose a different available member.");
        const notificationGame = game(gameId), notificationBefore = entrySnapshot(db, gameId);
        const current = db.prepare("SELECT * FROM entries WHERE game_id=? AND member_id=?").get(gameId, user.id);
        if (current?.partner_id) throw new HttpError(409, "You already have a partner for this date.");
        let partnerIsPlaceholder = false;
        if (partner !== null) {
          const partnerMember = db.prepare("SELECT id,name,active FROM members WHERE id=?").get(partner);
          if (!partnerMember || partnerMember.active !== 1) throw new HttpError(409, "That member is no longer available. Choose another partner.");
          const type = wildcardType(partnerMember.name);
          if (type === "director") admin(context.actor);
          if (type === "guest" && !guestsAllowed(gameId) && !(context.actor.role === "admin" && context.actor.id !== user.id)) throw new HttpError(409, "This game does not admit guests.");
          partnerIsPlaceholder = !!type;
          if (partnerIsPlaceholder) {
            // Overbookable placeholder: the assignment is stored once, from the
            // real member to the placeholder. Remove any legacy reciprocal row
            // this placeholder owns so the assignment cannot be stored twice.
            db.prepare("DELETE FROM entries WHERE game_id=? AND member_id=? AND (partner_id IS NULL OR partner_id=?)").run(gameId, partner, user.id);
          } else if (db.prepare("SELECT partner_id FROM entries WHERE game_id=? AND member_id=?").get(gameId, partner)?.partner_id) {
            throw new HttpError(409, "That member is no longer available. Choose another partner.");
          }
        }
        const upsert = db.prepare("INSERT INTO entries(game_id,member_id,partner_id) VALUES(?,?,?) ON CONFLICT(game_id,member_id) DO UPDATE SET partner_id=excluded.partner_id");
        upsert.run(gameId, user.id, partner);
        if (partner !== null && !partnerIsPlaceholder) upsert.run(gameId, partner, user.id);
        auditScheduling(context, gameId, "register");
        queueChanges(db, { game: notificationGame, before: notificationBefore, after: entrySnapshot(db, gameId), actor: context.actor });
      });
      return reply(200, { ok: true });
    } },
    { methods: ["DELETE"], path: /^\/api\/games\/(\d+)\/entry$/, run: async ({ req, res, url, route, body, user, reply, match }) => {
      const gameId = Number(match[1]);
      transaction(db, () => {
        const context = schedulingTarget(req, body, gameId);
        const user = context.target;
        const notificationGame = game(gameId), notificationBefore = entrySnapshot(db, gameId);
        // Remove legacy reciprocal rows owned by placeholders that point back at
        // this member, so a cancelled assignment disappears completely.
        removeEntryRows(gameId, user.id);
        auditScheduling(context, gameId, "cancel");
        queueChanges(db, { game: notificationGame, before: notificationBefore, after: entrySnapshot(db, gameId), actor: context.actor });
      });
      return reply(200, { ok: true });
    } },
    // Standby and Director views: apply one duty to several dates at once. Every date is checked on its own,
    // so a date that cannot change is skipped with a reason and never blocks the others.
    { methods: ["POST"], path: "/api/duty-batch", run: async ({ req, body, reply }) => {
      const actor = auth(req);
      const duty = db.prepare("SELECT id,name FROM members WHERE id=?").get(Number(body.dutyId));
      const type = duty ? wildcardType(duty.name) : null;
      if (type !== "standby" && type !== "director") throw new HttpError(400, "Choose Standby or Director.");
      if (body.action !== "add" && body.action !== "remove") throw new HttpError(400, "Choose whether to add or remove.");
      const ids = Array.isArray(body.gameIds) ? [...new Set(body.gameIds)] : [];
      if (!ids.length || ids.length > 60 || ids.some(id => !Number.isSafeInteger(id) || id <= 0)) throw new HttpError(400, "Choose between 1 and 60 dates.");
      if (body.replace !== undefined && typeof body.replace !== "boolean") throw new HttpError(400, "Choose whether to replace an existing director.");
      if (type === "director") admin(actor);
      let target = actor;
      if (body.memberId !== undefined && body.memberId !== actor.id) {
        admin(actor);
        target = db.prepare("SELECT id,name,active FROM members WHERE id=?").get(body.memberId);
        if (!Number.isSafeInteger(body.memberId) || !target || target.active !== 1 || wildcardType(target.name))
          throw new HttpError(409, "That member is no longer available. Choose another active member.");
      }
      const results = transaction(db, () => ids.map(gameId => {
        const row = db.prepare("SELECT * FROM games WHERE id=?").get(gameId);
        if (!row) return { gameId, status: "skipped", reason: "This date no longer exists." };
        const base = { gameId, date: row.date };
        const skip = reason => ({ ...base, status: "skipped", reason });
        if (row.date < today()) return skip("This date has passed.");
        const before = entrySnapshot(db, gameId);
        const holders = () => db.prepare("SELECT e.member_id AS id,m.name FROM entries e JOIN members m ON m.id=e.member_id WHERE e.game_id=? AND e.partner_id=? ORDER BY m.name").all(gameId, duty.id);
        const record = (who, action, snapshot) => {
          if (who.id !== actor.id) auditScheduling({ actor, target: who, date: row.date, before: snapshot }, gameId, action);
        };
        const drop = who => {
          const snapshot = schedulingSnapshot(gameId);
          removeEntryRows(gameId, who.id); record(who, "cancel", snapshot);
        };
        if (body.action === "remove") {
          const found = type === "director" ? holders() : holders().filter(h => h.id === target.id);
          if (!found.length) return skip(type === "director" ? "No director is assigned." : `${target.id === actor.id ? "You are" : target.name + " is"} not on standby.`);
          for (const holder of found) drop(holder);
        } else {
          const current = db.prepare("SELECT partner_id FROM entries WHERE game_id=? AND member_id=?").get(gameId, target.id);
          const existing = holders();
          if (current?.partner_id === duty.id) return skip(type === "director" ? `${target.name} is already the director.` : "Already on standby.");
          if (current?.partner_id) return skip(`${target.id === actor.id ? "You are" : target.name + " is"} already registered with a partner or other status.`);
          if (type === "director" && existing.length && body.replace !== true) return skip(`Already has a director (${existing.map(h => h.name).join(", ")}).`);
          const snapshot = schedulingSnapshot(gameId);
          db.prepare("DELETE FROM entries WHERE game_id=? AND member_id=? AND (partner_id IS NULL OR partner_id=?)").run(gameId, duty.id, target.id);
          db.prepare("INSERT INTO entries(game_id,member_id,partner_id) VALUES(?,?,?) ON CONFLICT(game_id,member_id) DO UPDATE SET partner_id=excluded.partner_id").run(gameId, target.id, duty.id);
          record(target, "register", snapshot);
          if (type === "director") for (const holder of existing) drop(holder);
        }
        queueChanges(db, { game: row, before, after: entrySnapshot(db, gameId), actor });
        return { ...base, status: "done" };
      }));
      return reply(200, { results, done: results.filter(r => r.status === "done").length });
    } },
    { methods: ["POST"], path: "/api/games", run: async ({ req, res, url, route, body, user, reply, match }) => {
      admin(user);
      const name = gameName(body.name);
      const eventType = body.eventType === undefined ? "pairs" : body.eventType;
      if (!["pairs", "teams"].includes(eventType)) throw new HttpError(400, "Choose Pairs or Teams.");
      const gameType = body.gameType === undefined || body.gameType === "" ? DEFAULT_GAME_TYPE : cleanGameType(body.gameType);
      if (body.guestsAllowed !== undefined && typeof body.guestsAllowed !== "boolean") throw new HttpError(400, "Choose whether guests are allowed.");
      if (body.online !== undefined && typeof body.online !== "boolean") throw new HttpError(400, "Choose whether this is an online game.");
      const date = String(body.date || ""), time = String(body.time || "");
      const parsed = new Date(`${date}T12:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date ||
          date < today() || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
        throw new HttpError(400, "Choose a current or future date and a valid time.");
      const result = transaction(db, () => {
        admin(auth(req));
        if (db.prepare("SELECT id FROM games WHERE date=?").get(date)) throw new HttpError(409, "This playing date already exists.");
        return db.prepare("INSERT INTO games(date,time,name,event_type,acbl_game_type) VALUES(?,?,?,?,?)").run(date, time, name, eventType, gameType);
      });
      if (body.guestsAllowed === false || body.online === true) transaction(db, () => {
        if (body.guestsAllowed === false) setGuestsAllowed(Number(result.lastInsertRowid), false);
        if (body.online === true) setOnline(Number(result.lastInsertRowid), true);
      });
      return reply(201, { id: Number(result.lastInsertRowid), guestsAllowed: body.guestsAllowed !== false, online: body.online === true, date, name, eventType, gameType });
    } },
    { methods: ["POST"], path: "/api/members", run: async ({ req, res, url, route, body, user, reply, match }) => {
      admin(user);
      return reply(201, { id: transaction(db, () => { admin(auth(req)); return addMember(db, body); }) });
    } },
  ];
  const server = http.createServer(async (req, res) => {
    req.cabcResponse = res;
    const reply = (status, data) => {
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify(data));
    };
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' blob:; connect-src 'self'; object-src blob:; frame-src 'self' blob:; base-uri 'self'; form-action 'self'");
    try {
      const url = new URL(req.url, "http://localhost");
      const route = url.pathname;
      if (!route.startsWith("/api/")) {
        if (!["GET", "HEAD"].includes(req.method)) throw new HttpError(405, "Method not allowed.");
        const files = { "/": "index.html", "/index.html": "index.html", "/app.js": "app.js", "/style.css": "style.css", "/config.js": "config.js", "/pdf-viewer.mjs": "pdf-viewer.mjs", "/print.mjs": "print.mjs", "/roster.mjs": "roster.mjs", "/documents.mjs": "documents.mjs", "/panels.mjs": "panels.mjs", "/profile-page.mjs": "profile-page.mjs", "/accounts.mjs": "accounts.mjs", "/markdown.mjs": "markdown.mjs", "/slides-page.mjs": "slides-page.mjs", "/cards-page.mjs": "cards-page.mjs", "/guests-page.mjs": "guests-page.mjs", "/reports-page.mjs": "reports-page.mjs", "/network-page.mjs": "network-page.mjs", "/calendar.mjs": "calendar.mjs",
          "/web-app.js": "web-app.js", "/sw.js": "sw.js", "/manifest.webmanifest": "manifest.webmanifest",
          "/apple-touch-icon.png": "apple-touch-icon.png", "/app-icon-192.png": "app-icon-192.png", "/app-icon-512.png": "app-icon-512.png",
          "/slides/table.webp": "slides/table.webp", "/slides/room.webp": "slides/room.webp",
          "/slides/cabc-65.webp": "slides/cabc-65.webp", "/slides/cabc-collage-2.webp": "slides/cabc-collage-2.webp", "/slides/cabc-collage-2-portrait.webp": "slides/cabc-collage-2-portrait.webp", "/favicon.png": "favicon.png", "/club-logo.png": "club-logo.png" };
        const file = Object.hasOwn(files, route) ? files[route] : (PDF_ASSETS.has(route) || HELP_ASSETS.has(route) || CARD_ASSET.test(route)) ? route.slice(1) : route === "/card/" ? "card/index.html" : null;
        if (!file) throw new HttpError(404, "Not found.");
        let content;
        try { content = await readFile(path.join(publicRoot, file)); }
        catch (error) {
          if (["ENOENT", "ENOTDIR"].includes(error.code))
            throw new HttpError(404, "Public file not found. Check PUBLIC_DIR and uploaded assets.");
          throw error;
        }
        const mime = file.endsWith(".html") ? "text/html" : file.endsWith(".css") ? "text/css" : /\.(m?js)$/.test(file) ? "text/javascript" : file.endsWith(".webmanifest") ? "application/manifest+json" : file.endsWith(".png") ? "image/png" : file.endsWith(".webp") ? "image/webp" : file.endsWith(".pdf") ? "application/pdf" : file.endsWith(".ttf") ? "font/ttf" : /LICENSE[^/]*$/.test(file) ? "text/plain" : "application/octet-stream";
        const textual = mime.startsWith("text/") || mime === "application/manifest+json";
        res.writeHead(200, { "Content-Type": textual ? `${mime}; charset=utf-8` : mime, "Cache-Control": file.startsWith("card/assets/") ? "public, max-age=31536000, immutable" : "no-cache" });
        res.end(req.method === "HEAD" ? undefined : content);
        return;
      }
      // Slides are public to read; their handler checks administrator access for everything else.
      if (route === "/api/slides" || route === "/api/slides/order" || /^\/api\/slides\/\d+(\/(image|portrait))?$/.test(route)) {
        await handleSlides(req, res, url, reply);
        return;
      }
      if (route === "/api/convention-cards" || route === "/api/convention-cards/partners" || /^\/api\/convention-cards\/\d+$/.test(route)) {
        await handleCards(req, res, url, reply);
        return;
      }
      if (route === "/api/documents" || /^\/api\/documents\/\d+(\/file)?$/.test(route)) {
        const actor = auth(req);
        if (actor.role === "guest") throw new HttpError(403, "Guests can see only the dates they are invited to.");
        await handleDocuments(req, res, url, actor, reply);
        return;
      }
      let body = {};
      if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
        if (!req.headers["content-type"]?.startsWith("application/json")) throw new HttpError(415, "JSON required.");
        const chunks = []; let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 16384) throw new HttpError(413, "Request too large.");
          chunks.push(chunk);
        }
        try { body = JSON.parse(Buffer.concat(chunks).toString() || "{}"); }
        catch { throw new HttpError(400, "Invalid request."); }
        if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "Invalid request.");
      }
      let match = null;
      const found = ROUTES.find(r => r.methods.includes(req.method) && (typeof r.path === "string" ? r.path === route : (match = r.path.exec(route))));
      // Anything but a public route needs a signed-in member first, even if the route is unknown.
      const user = found?.public ? null : auth(req);
      if (!found) throw new HttpError(404, "Not found.");
      if (user?.role === "guest" && !guestMayUse(req.method, route)) throw new HttpError(403, "Guests can see only the dates they are invited to.");
      return await found.run({ req, res, url, route, body, user, reply, match });
    } catch (error) {
      if (error.status === 401 && cookieAuth(req) &&
          req.url.split("?")[0] !== "/api/login" && !res.headersSent)
        res.setHeader("Set-Cookie", cookieHeader());
      if (!res.headersSent) reply(error.status || 500, { error: error.status ? error.message : "Something went wrong. Please try again." });
    }
  });
  server.headersTimeout = 15000;
  // Bounded 10 MiB document uploads need more time on slower member connections.
  server.requestTimeout = 120000;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    process.umask(0o077);
    const db = openDatabase();
    const server = createApp({ db, preview: process.env.PREVIEW_MODE === "1", previewToday: process.env.PREVIEW_TODAY });
    server.listen(Number(process.env.PORT || 5005), "0.0.0.0", () => console.log("CABC server ready."));
    for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => server.close(() => { db.close(); process.exit(0); }));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
