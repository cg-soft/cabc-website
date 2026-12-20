import { randomBytes } from "node:crypto";
import { HttpError, transaction, wildcardType } from "./db.mjs";

// Convention cards. Every signed-in member can read every card; the owner and the editors (usually the partner) can change one;
// only the owner or an administrator deletes a card or changes who edits it. A save names the version it started from,
// and a stale save is answered with 409 and the card as it is now, so the editor can merge.
export const MAX_CARD_BYTES = 262_144;
const MAX_BODY = 300_000;
const MAX_EDITORS = 4;

async function readJson(req) {
  if (!req.headers["content-type"]?.startsWith("application/json")) throw new HttpError(415, "JSON required.");
  const chunks = []; let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > MAX_BODY) { req.resume(); throw new HttpError(413, "This convention card is too large."); }
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString() || "{}");
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
    return body;
  } catch { throw new HttpError(400, "Invalid request."); }
}
const text = (value, label, max, required) => {
  if (value === undefined || value === null || value === "") { if (required) throw new HttpError(400, `Give the card a ${label}.`); return null; }
  if (typeof value !== "string" || value.trim().length > max || /[\u0000-\u001f\u007f]/.test(value))
    throw new HttpError(400, `Use a ${label} of at most ${max} characters.`);
  return value.trim() || (required ? (() => { throw new HttpError(400, `Give the card a ${label}.`); })() : null);
};
function cardJson(value) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) throw new HttpError(400, "Invalid convention card.");
  const json = JSON.stringify(value);
  if (Buffer.byteLength(json) > MAX_CARD_BYTES) throw new HttpError(413, "This convention card is too large.");
  return json;
}

export function createCardHandler({ db, authenticate }) {
  const log = (actor, action, card, extra = {}) => {
    const at = new Date().toISOString();
    db.prepare("INSERT INTO metadata VALUES(?,?)").run(`card-audit:${at}:${randomBytes(4).toString("hex")}`,
      JSON.stringify({ at, action, actorId: actor.id, actor: actor.name, cardId: card.id, name: card.name, ...extra }));
  };
  const editorsOf = id => db.prepare("SELECT m.id,m.name FROM convention_card_editors e JOIN members m ON m.id=e.member_id WHERE e.card_id=? ORDER BY m.name").all(id).map(r => ({ id: r.id, name: r.name }));
  const row = id => db.prepare("SELECT c.*,o.name AS owner_name,u.name AS updated_by_name FROM convention_cards c JOIN members o ON o.id=c.owner_id LEFT JOIN members u ON u.id=c.updated_by WHERE c.id=?").get(id);
  const roleOf = (card, user) => card.owner_id === user.id ? "owner"
    : db.prepare("SELECT 1 FROM convention_card_editors WHERE card_id=? AND member_id=?").get(card.id, user.id) ? "editor"
    : user.role === "admin" ? "admin" : "viewer";
  const present = (card, user, withData) => {
    const role = roleOf(card, user);
    const out = { id: card.id, name: card.name, description: card.description, ownerId: card.owner_id, ownerName: card.owner_name, editors: editorsOf(card.id),
      version: card.version, createdAt: card.created_at, updatedAt: card.updated_at, updatedByName: card.updated_by_name ?? null,
      role, canEdit: role !== "viewer", canManage: role === "owner" || role === "admin" };
    if (withData) out.cardData = card.card_data ? JSON.parse(card.card_data) : null;
    return out;
  };
  // A card is named for the people who play it: the owner first, then the partners ("Ann Lee and Bo Wu").
  const nameFor = (ownerId, editorIds) => {
    const names = [ownerId, ...editorIds].map(id => db.prepare("SELECT name FROM members WHERE id=?").get(id)?.name).filter(Boolean);
    const label = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0] || "Convention card";
    return label.slice(0, 80);
  };
  const people = (ids, ownerId) => {
    if (ids === undefined) return undefined;
    if (!Array.isArray(ids) || ids.length > MAX_EDITORS || ids.some(v => !Number.isSafeInteger(v))) throw new HttpError(400, "Invalid list of editors.");
    const unique = [...new Set(ids)].filter(v => v !== ownerId);
    if (unique.length > 1) throw new HttpError(400, "A card is played with a single partner. Duplicate the card for another partner.");
    for (const id of unique) {
      const m = db.prepare("SELECT name,active FROM members WHERE id=?").get(id);
      if (!m || m.active !== 1 || wildcardType(m.name)) throw new HttpError(400, "Choose active club members as editors.");
    }
    return unique;
  };
  const setEditors = (cardId, ids) => {
    db.prepare("DELETE FROM convention_card_editors WHERE card_id=?").run(cardId);
    for (const id of ids) db.prepare("INSERT INTO convention_card_editors VALUES(?,?)").run(cardId, id);
  };
  return async function handle(req, res, url, reply) {
    const route = url.pathname;
    const match = /^\/api\/convention-cards\/(\d+)(\/editors)?$/.exec(route);
    const id = match ? Number(match[1]) : null;
    const user = authenticate(req);
    // A guest can play a card with a member but cannot create cards or read other pairs' cards.
    const guest = user.role === "guest";
    if (req.method === "GET" && route === "/api/convention-cards/partners") {
      // Everyone who can be chosen as the partner on a card, guests included.
      const people = db.prepare("SELECT id,name FROM members WHERE active=1 AND id<>? ORDER BY name COLLATE NOCASE").all(user.id).filter(m => !wildcardType(m.name));
      return reply(200, { members: people.map(m => ({ id: m.id, name: m.name })) });
    }
    if (req.method === "GET" && route === "/api/convention-cards") {
      const rows = db.prepare("SELECT c.id FROM convention_cards c ORDER BY c.updated_at DESC,c.id DESC").all();
      const cards = rows.map(r => present(row(r.id), user, false));
      return reply(200, { cards: guest ? cards.filter(card => card.role === "editor") : cards });
    }
    if (req.method === "GET" && match && !match[2]) {
      const card = row(id);
      if (!card) throw new HttpError(404, "Convention card not found.");
      if (guest && roleOf(card, user) !== "editor") throw new HttpError(404, "Convention card not found.");
      return reply(200, { card: present(card, user, true) });
    }
    if (req.method === "POST" && route === "/api/convention-cards") {
      const body = await readJson(req);
      if (guest) throw new HttpError(403, "Guests cannot create convention cards.");
      const created = transaction(db, () => {
        const actor = authenticate(req);
        const editors = people(body.editorIds, actor.id) ?? [];
        const name = nameFor(actor.id, editors);
        let description = "", data = null;
        if (body.copyFrom !== undefined) {
          // A duplicate starts from another card's contents, with the new pair's names on it.
          if (!Number.isSafeInteger(body.copyFrom)) throw new HttpError(400, "Choose a card to duplicate.");
          const source = row(body.copyFrom);
          if (!source) throw new HttpError(404, "Convention card not found.");
          description = source.description;
          if (source.card_data) {
            const copy = JSON.parse(source.card_data);
            copy.metadata = { ...(copy.metadata && typeof copy.metadata === "object" ? copy.metadata : {}), partner_names: name };
            data = cardJson(copy) ?? null;
          }
        }
        const at = new Date().toISOString();
        const result = db.prepare("INSERT INTO convention_cards(owner_id,name,description,card_data,created_at,updated_at,updated_by) VALUES(?,?,?,?,?,?,?)")
          .run(actor.id, name, description, data, at, at, actor.id);
        const cardId = Number(result.lastInsertRowid);
        setEditors(cardId, editors);
        log(actor, "created", { id: cardId, name }, { editors });
        return cardId;
      });
      return reply(201, { card: present(row(created), user, true) });
    }
    if (!match) throw new HttpError(404, "Not found.");
    if (req.method === "PUT" && match[2]) {
      const body = await readJson(req);
      const result = transaction(db, () => {
        const actor = authenticate(req);
        const card = row(id);
        if (!card) throw new HttpError(404, "Convention card not found.");
        if (!["owner", "admin"].includes(roleOf(card, actor))) throw new HttpError(403, "Only the owner or an administrator can change who edits this card.");
        const editors = people(body.editorIds, card.owner_id);
        if (!editors) throw new HttpError(400, "Invalid list of editors.");
        setEditors(id, editors);
        db.prepare("UPDATE convention_cards SET name=? WHERE id=?").run(nameFor(card.owner_id, editors), id);
        log(actor, "shared", card, { editors });
        return row(id);
      });
      return reply(200, { card: present(result, user, false) });
    }
    if (req.method === "PUT") {
      const body = await readJson(req);
      if (!Number.isSafeInteger(body.version)) throw new HttpError(400, "Reload the card and try again.");
      const data = cardJson(body.cardData);
      const description = body.description === undefined ? undefined : text(body.description, "description", 400, false);
      const outcome = transaction(db, () => {
        const actor = authenticate(req);
        const card = row(id);
        if (!card) throw new HttpError(404, "Convention card not found.");
        if (roleOf(card, actor) === "viewer") throw new HttpError(403, "Only the owner and the editors can change this card.");
        if (card.version !== body.version) return { conflict: card };
        db.prepare("UPDATE convention_cards SET name=?,description=?,card_data=?,version=version+1,updated_at=?,updated_by=? WHERE id=?")
          .run(card.name, description === undefined ? card.description : description, data === undefined ? card.card_data : data, new Date().toISOString(), actor.id, id);
        return { saved: row(id) };
      });
      if (outcome.conflict) {
        const c = outcome.conflict;
        return reply(409, { error: "Your partner saved this card since you opened it.", conflict: { version: c.version, card_data: c.card_data ? JSON.parse(c.card_data) : null, updatedByName: c.updated_by_name ?? null } });
      }
      return reply(200, { card: present(outcome.saved, user, true) });
    }
    if (req.method === "DELETE" && !match[2]) {
      await readJson(req);
      transaction(db, () => {
        const actor = authenticate(req);
        const card = row(id);
        if (!card) throw new HttpError(404, "Convention card not found.");
        if (!["owner", "admin"].includes(roleOf(card, actor))) throw new HttpError(403, "Only the owner or an administrator can delete this card.");
        db.prepare("DELETE FROM convention_cards WHERE id=?").run(id);
        log(actor, "deleted", card);
      });
      return reply(200, { ok: true });
    }
    throw new HttpError(405, "Method not allowed.");
  };
}
