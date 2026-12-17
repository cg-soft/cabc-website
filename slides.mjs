import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { HttpError, transaction } from "./db.mjs";

// The homepage slideshow. Anyone can read the active slides and their images; only administrators change them.
// Images arrive as base64 inside a JSON body (the browser has already resized them to WebP or JPEG).
export const MAX_SLIDES = 12;
export const MAX_IMAGE_BYTES = 1_500_000;
const MAX_BODY = 4_200_000;
const LIST = "id,position,caption,alt,contain,active,image_type,portrait_type,revision,updated_at,length(image) AS image_bytes,length(portrait) AS portrait_bytes";

export function imageType(bytes) {
  if (bytes.length > 12 && bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  return null;
}
function decodeImage(value, label) {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new HttpError(400, `Choose a valid ${label} image.`);
  const bytes = Buffer.from(value, "base64");
  const type = imageType(bytes);
  if (!type) throw new HttpError(400, `The ${label} image must be a WebP, JPEG or PNG picture.`);
  if (bytes.length > MAX_IMAGE_BYTES) throw new HttpError(413, `The ${label} image must be smaller than 1.5 MB. Choose a smaller picture.`);
  return { bytes, type };
}
function fields(body, partial) {
  const out = {};
  if (!partial || body.caption !== undefined) {
    if (typeof body.caption !== "string" || body.caption.trim().length > 120 || /[\u0000-\u001f\u007f]/.test(body.caption))
      throw new HttpError(400, "Use a caption of at most 120 characters.");
    out.caption = body.caption.trim();
  }
  if (!partial || body.alt !== undefined) {
    if (typeof body.alt !== "string" || !body.alt.trim() || body.alt.trim().length > 400 || /[\u0000-\u001f\u007f]/.test(body.alt))
      throw new HttpError(400, "Describe the picture for screen readers, up to 400 characters.");
    out.alt = body.alt.trim();
  }
  for (const key of ["contain", "active"]) if (body[key] !== undefined) {
    if (typeof body[key] !== "boolean") throw new HttpError(400, "Invalid slide setting.");
    out[key] = body[key] ? 1 : 0;
  }
  return out;
}
async function readJson(req) {
  if (!req.headers["content-type"]?.startsWith("application/json")) throw new HttpError(415, "JSON required.");
  if (req.headers["content-length"] && Number(req.headers["content-length"]) > MAX_BODY) { req.resume(); throw new HttpError(413, "These pictures are too large. Choose smaller ones."); }
  const chunks = []; let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > MAX_BODY) { req.resume(); throw new HttpError(413, "These pictures are too large. Choose smaller ones."); }
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString() || "{}");
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
    return body;
  } catch { throw new HttpError(400, "Invalid request."); }
}
const present = row => ({ id: row.id, position: row.position, caption: row.caption, alt: row.alt, contain: row.contain === 1, active: row.active === 1,
  hasPortrait: row.portrait_bytes > 0, revision: row.revision, updatedAt: row.updated_at, imageBytes: row.image_bytes, portraitBytes: row.portrait_bytes || 0 });

export function createSlideHandler({ db, authenticate }) {
  const log = (actor, action, slide) => {
    const at = new Date().toISOString();
    db.prepare("INSERT INTO metadata VALUES(?,?)").run(`slide-audit:${at}:${randomBytes(4).toString("hex")}`,
      JSON.stringify({ at, action, actorId: actor.id, actor: actor.name, slideId: slide.id, caption: slide.caption }));
  };
  const administrator = user => { if (user.role !== "admin") throw new HttpError(403, "Administrator access required."); };
  const optionalUser = req => { try { return authenticate(req); } catch { return null; } };
  return async function handle(req, res, url, reply) {
    const route = url.pathname;
    const match = /^\/api\/slides\/(\d+)(?:\/(image|portrait))?$/.exec(route);
    const id = match ? Number(match[1]) : null;
    const read = () => db.prepare(`SELECT ${LIST} FROM slides WHERE id=?`).get(id);
    if (req.method === "GET" && route === "/api/slides") {
      const all = url.searchParams.get("all") === "1";
      if (all) administrator(authenticate(req));
      const rows = db.prepare(`SELECT ${LIST} FROM slides ${all ? "" : "WHERE active=1"} ORDER BY position,id`).all();
      return reply(200, { slides: rows.map(present), max: MAX_SLIDES });
    }
    if (req.method === "GET" && match?.[2]) {
      const part = match[2];
      const row = db.prepare(`SELECT active,revision,${part} AS data,${part}_type AS type FROM slides WHERE id=?`).get(id);
      if (!row || !row.data) throw new HttpError(404, "Picture not found.");
      if (row.active !== 1) { const user = optionalUser(req); if (!user || user.role !== "admin") throw new HttpError(404, "Picture not found."); }
      const bytes = Buffer.from(row.data);
      res.writeHead(200, { "Content-Type": row.type, "Content-Length": bytes.length, "X-Content-Type-Options": "nosniff",
        // The address carries the revision, so a changed picture always has a new address.
        "Cache-Control": url.searchParams.get("v") === String(row.revision) ? "public, max-age=31536000, immutable" : "no-cache" });
      res.end(bytes);
      return;
    }
    const actorNow = () => { const user = authenticate(req); administrator(user); return user; };
    if (req.method === "POST" && route === "/api/slides") {
      administrator(authenticate(req));
      const body = await readJson(req);
      const text = fields(body, false);
      const image = decodeImage(body.image, "wide");
      const portrait = body.portrait ? decodeImage(body.portrait, "phone") : null;
      const created = transaction(db, () => {
        const actor = actorNow();
        if (db.prepare("SELECT count(*) AS n FROM slides").get().n >= MAX_SLIDES) throw new HttpError(409, `The slideshow can have at most ${MAX_SLIDES} slides. Delete one first.`);
        const position = (db.prepare("SELECT max(position) AS p FROM slides").get().p ?? 0) + 1;
        const result = db.prepare("INSERT INTO slides(position,caption,alt,contain,active,image,image_type,portrait,portrait_type,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
          .run(position, text.caption, text.alt, text.contain ?? 0, text.active ?? 1, image.bytes, image.type, portrait?.bytes ?? null, portrait?.type ?? null, new Date().toISOString());
        const row = db.prepare(`SELECT ${LIST} FROM slides WHERE id=?`).get(Number(result.lastInsertRowid));
        log(actor, "added", row);
        return row;
      });
      return reply(201, { slide: present(created) });
    }
    if (req.method === "POST" && route === "/api/slides/order") {
      administrator(authenticate(req));
      const body = await readJson(req);
      if (!Array.isArray(body.ids) || body.ids.some(value => !Number.isSafeInteger(value))) throw new HttpError(400, "Invalid slide order.");
      transaction(db, () => {
        const actor = actorNow();
        const current = db.prepare("SELECT id FROM slides").all().map(r => r.id).sort((a, b) => a - b);
        if (JSON.stringify([...body.ids].sort((a, b) => a - b)) !== JSON.stringify(current))
          throw new HttpError(409, "The slides changed. Reload the page and try again.");
        body.ids.forEach((slideId, index) => db.prepare("UPDATE slides SET position=? WHERE id=?").run(index + 1, slideId));
        log(actor, "reordered", { id: 0, caption: "" });
      });
      return reply(200, { ok: true });
    }
    if (match && !match[2] && ["PATCH", "DELETE"].includes(req.method)) {
      administrator(authenticate(req));
      const body = await readJson(req);
      if (!Number.isSafeInteger(body.revision)) throw new HttpError(400, "Reload the page and try again.");
      const text = req.method === "PATCH" ? fields(body, true) : null;
      const image = body.image ? decodeImage(body.image, "wide") : null;
      const portrait = body.portrait ? decodeImage(body.portrait, "phone") : null;
      const result = transaction(db, () => {
        const actor = actorNow();
        const row = read();
        if (!row) throw new HttpError(404, "Slide not found.");
        if (row.revision !== body.revision) throw new HttpError(409, "This slide changed. Reload the page and try again.");
        if (req.method === "DELETE") {
          db.prepare("DELETE FROM slides WHERE id=?").run(id);
          log(actor, "deleted", row);
          return null;
        }
        const next = { ...text };
        const sets = Object.keys(next).map(key => `${key}=?`);
        const values = Object.values(next);
        if (image) { sets.push("image=?", "image_type=?"); values.push(image.bytes, image.type); }
        if (portrait) { sets.push("portrait=?", "portrait_type=?"); values.push(portrait.bytes, portrait.type); }
        else if (body.removePortrait === true) sets.push("portrait=NULL", "portrait_type=NULL");
        sets.push("revision=revision+1", "updated_at=?"); values.push(new Date().toISOString());
        db.prepare(`UPDATE slides SET ${sets.join(",")} WHERE id=?`).run(...values, id);
        const after = read();
        log(actor, text.active !== undefined && row.active !== after.active ? (after.active ? "shown" : "hidden") : "edited", after);
        return after;
      });
      return reply(200, result ? { slide: present(result) } : { ok: true });
    }
    throw new HttpError(404, "Not found.");
  };
}

// Copies the original homepage slides into an empty slides table. `directory` holds cabc-65.webp and the collage files.
const ORIGINAL_SLIDES = [
  { file: "cabc-65.webp", caption: "CABC 65th anniversary", contain: 1, alt: "Six club anniversary photos on green felt, centered on the group holding the CABC 65 sign." },
  { file: "cabc-collage-2.webp", portrait: "cabc-collage-2-portrait.webp", caption: "Club members and trophy", contain: 1,
    alt: "Club photos on green felt, centered on a group of members laughing together, with a bridge game, two members and the Harriet Kwong Memorial Trophy around it." }
];
export function seedSlides(db, directory) {
  return transaction(db, () => {
    if (db.prepare("SELECT count(*) AS n FROM slides").get().n) return 0;
    let position = 0;
    for (const slide of ORIGINAL_SLIDES) {
      const image = readFileSync(path.join(directory, slide.file));
      const portrait = slide.portrait ? readFileSync(path.join(directory, slide.portrait)) : null;
      db.prepare("INSERT INTO slides(position,caption,alt,contain,active,image,image_type,portrait,portrait_type,updated_at) VALUES(?,?,?,?,1,?,?,?,?,?)")
        .run(++position, slide.caption, slide.alt, slide.contain, image, imageType(image), portrait, portrait ? imageType(portrait) : null, new Date().toISOString());
    }
    return position;
  });
}
