import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { once } from "node:events";
import { execFileSync } from "node:child_process";
import { openDatabase, addMember } from "./db.mjs";
import { createApp } from "./server.mjs";
import { seedSlides, imageType, MAX_SLIDES } from "./slides.mjs";

const webp = (size = 40) => Buffer.concat([Buffer.from("RIFF"), Buffer.from([size, 0, 0, 0]), Buffer.from("WEBPVP8 "), Buffer.alloc(size)]);
const jpeg = () => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);

test("homepage slideshow", async t => {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-slides-"));
  let db, server;
  try {
    db = openDatabase(path.join(directory, "club.sqlite"), true);
    const password = "Fictional-slides-tests-12345";
    addMember(db, { name: "-Guest-", email: "guest@example.test", password });
    addMember(db, { name: "QA Admin", email: "admin@example.test", password }, "admin");
    addMember(db, { name: "QA Member", email: "member@example.test", password });
    db.prepare("INSERT INTO metadata VALUES('preview','1')").run();
    server = createApp({ db, preview: true, previewToday: "2026-10-24" });
    server.listen(0, "127.0.0.1"); await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    const login = async email => (await (await fetch(`${base}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) })).json()).token;
    const admin = await login("admin@example.test"), member = await login("member@example.test");
    const call = async (method, route, token, body) => {
      const r = await fetch(`${base}/api${route}`, { method, headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
      const type = r.headers.get("content-type") || "";
      return { status: r.status, headers: r.headers, body: type.includes("json") ? await r.json() : Buffer.from(await r.arrayBuffer()) };
    };
    const add = (extra = {}, token = admin) => call("POST", "/slides", token, { caption: "Club night", alt: "Members at the tables", image: webp().toString("base64"), ...extra });

    await t.test("an empty list is public", async () => {
      const r = await call("GET", "/slides");
      assert.equal(r.status, 200); assert.deepEqual(r.body.slides, []);
    });
    await t.test("only administrators can add, and pictures are checked", async () => {
      assert.equal((await add({}, null)).status, 401);
      assert.equal((await add({}, member)).status, 403);
      assert.equal((await add({ alt: "" })).status, 400);
      assert.equal((await add({ caption: "x".repeat(121) })).status, 400);
      assert.equal((await add({ image: Buffer.from("<svg onload=alert(1)>").toString("base64") })).status, 400);
      assert.equal((await add({ image: "not base64!" })).status, 400);
      assert.equal((await add({ image: Buffer.concat([webp(), Buffer.alloc(1_500_000)]).toString("base64") })).status, 413);
      assert.equal((await add({ portrait: Buffer.from("junk").toString("base64") })).status, 400);
      assert.equal((await call("GET", "/slides")).body.slides.length, 0);
    });
    let first, second;
    await t.test("adding keeps order and serves the pictures publicly", async () => {
      first = (await add()).body.slide;
      second = (await add({ caption: "Trophy", portrait: jpeg().toString("base64"), contain: true })).body.slide;
      assert.deepEqual([first.position, second.position, second.hasPortrait, second.contain], [1, 2, true, true]);
      const list = (await call("GET", "/slides")).body.slides;
      assert.deepEqual(list.map(s => s.caption), ["Club night", "Trophy"]);
      const wide = await call("GET", `/slides/${first.id}/image?v=${first.revision}`);
      assert.equal(wide.status, 200); assert.equal(wide.headers.get("content-type"), "image/webp");
      assert.match(wide.headers.get("cache-control"), /immutable/);
      assert.equal(wide.headers.get("x-content-type-options"), "nosniff");
      assert.equal((await call("GET", `/slides/${first.id}/image`)).headers.get("cache-control"), "no-cache");
      assert.equal((await call("GET", `/slides/${second.id}/portrait`)).headers.get("content-type"), "image/jpeg");
      assert.equal((await call("GET", `/slides/${first.id}/portrait`)).status, 404);
    });
    await t.test("reordering needs every slide exactly once", async () => {
      assert.equal((await call("POST", "/slides/order", member, { ids: [second.id, first.id] })).status, 403);
      assert.equal((await call("POST", "/slides/order", admin, { ids: [second.id] })).status, 409);
      assert.equal((await call("POST", "/slides/order", admin, { ids: [second.id, first.id] })).status, 200);
      assert.deepEqual((await call("GET", "/slides")).body.slides.map(s => s.id), [second.id, first.id]);
    });
    await t.test("hidden slides are listed and shown only to administrators", async () => {
      const hidden = await call("PATCH", `/slides/${first.id}`, admin, { revision: first.revision, active: false });
      assert.equal(hidden.status, 200); assert.equal(hidden.body.slide.revision, first.revision + 1);
      assert.deepEqual((await call("GET", "/slides")).body.slides.map(s => s.id), [second.id]);
      assert.equal((await call("GET", "/slides?all=1")).status, 401);
      assert.equal((await call("GET", "/slides?all=1", member)).status, 403);
      assert.equal((await call("GET", "/slides?all=1", admin)).body.slides.length, 2);
      assert.equal((await call("GET", `/slides/${first.id}/image`)).status, 404);
      assert.equal((await call("GET", `/slides/${first.id}/image`, admin)).status, 200);
      first = hidden.body.slide;
    });
    await t.test("editing replaces and removes pictures and rejects stale changes", async () => {
      assert.equal((await call("PATCH", `/slides/${first.id}`, admin, { revision: first.revision - 1, caption: "Late" })).status, 409);
      const edited = await call("PATCH", `/slides/${second.id}`, admin, { revision: second.revision, caption: "Trophy night", removePortrait: true, image: jpeg().toString("base64") });
      assert.equal(edited.status, 200);
      assert.deepEqual([edited.body.slide.caption, edited.body.slide.hasPortrait], ["Trophy night", false]);
      assert.equal((await call("GET", `/slides/${second.id}/image`)).headers.get("content-type"), "image/jpeg");
      second = edited.body.slide;
    });
    await t.test("deleting removes the slide and everything is logged", async () => {
      assert.equal((await call("DELETE", `/slides/${first.id}`, member, { revision: first.revision })).status, 403);
      assert.equal((await call("DELETE", `/slides/${first.id}`, admin, {})).status, 400);
      assert.equal((await call("DELETE", `/slides/${first.id}`, admin, { revision: first.revision })).status, 200);
      assert.equal((await call("GET", `/slides/${first.id}/image`, admin)).status, 404);
      const log = db.prepare("SELECT value FROM metadata WHERE key LIKE 'slide-audit:%' ORDER BY key").all().map(r => JSON.parse(r.value).action);
      assert.deepEqual(log, ["added", "added", "reordered", "hidden", "edited", "deleted"]);
    });
    await t.test("the slideshow is limited to twelve slides", async () => {
      for (let n = (await call("GET", "/slides?all=1", admin)).body.slides.length; n < MAX_SLIDES; n++) assert.equal((await add()).status, 201);
      assert.equal((await add()).status, 409);
    });
  } finally {
    await new Promise(r => server ? server.close(r) : r()); db?.close(); rmSync(directory, { recursive: true, force: true });
  }
});

test("original slides are copied once, and upgrade restores a missing table", async t => {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-slides-seed-"));
  try {
    const file = path.join(directory, "club.sqlite");
    let db = openDatabase(file, true);
    assert.equal(seedSlides(db, "public/slides"), 2);
    assert.equal(seedSlides(db, "public/slides"), 0);
    const rows = db.prepare("SELECT caption,length(image) AS n,length(portrait) AS p,image_type FROM slides ORDER BY position").all();
    assert.deepEqual(rows.map(r => r.caption), ["CABC 65th anniversary", "Club members and trophy"]);
    assert.equal(rows[0].n, readFileSync("public/slides/cabc-65.webp").length);
    assert.ok(rows[1].p > 0); assert.equal(rows[0].image_type, "image/webp");
    db.exec("DROP TABLE slides"); db.close();
    assert.throws(() => openDatabase(file), /table slides/);
    const run = command => execFileSync(process.execPath, ["manage.mjs", command], { env: { ...process.env, DB_PATH: file }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    assert.match(run("upgrade"), /up to date/);
    db = openDatabase(file); assert.equal(db.prepare("SELECT count(*) AS n FROM slides").get().n, 0); db.close();
    assert.match(run("upgrade"), /up to date/, "running it again is harmless");
    assert.throws(() => run("install-slides"), /Usage/, "the old one-time commands are gone");
    assert.equal(imageType(Buffer.from("GIF89a....")), null);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
