import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { once } from "node:events";
import { openDatabase, addMember } from "./db.mjs";
import { createApp } from "./server.mjs";
import { renderMarkdown } from "./public/markdown.mjs";

test("markdown renderer", async t => {
  await t.test("formats the supported syntax", () => {
    assert.equal(renderMarkdown("Hello **bold** and *it*.\nNext line"), "<p>Hello <strong>bold</strong> and <em>it</em>.<br>Next line</p>");
    assert.equal(renderMarkdown("## Title\n\n- one\n- two\n\nEnd"), "<h2>Title</h2>\n<ul><li>one</li><li>two</li></ul>\n<p>End</p>");
    assert.equal(renderMarkdown("[mail](mailto:a@b.test) [site](https://x.test/a_b_c?q=1&r=2)"),
      '<p><a href="mailto:a@b.test">mail</a> <a href="https://x.test/a_b_c?q=1&amp;r=2" target="_blank" rel="noopener noreferrer">site</a></p>');
  });
  await t.test("never lets HTML or unsafe links through", () => {
    const out = renderMarkdown('<script>alert(1)</script> <img src=x onerror=y> [bad](javascript:alert(1)) [q](https://x.test/"onmouseover="z)');
    assert.doesNotMatch(out, /<script|<img|href="javascript|onmouseover="/i);
    assert.match(out, /&lt;script&gt;/);
    assert.equal(renderMarkdown(""), "");
  });
});

test("About text routes", async t => {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-about-"));
  let db, server;
  try {
    db = openDatabase(path.join(directory, "club.sqlite"), true);
    const password = "Fictional-about-tests-12345";
    addMember(db, { name: "-Guest-", email: "guest@example.test", password });
    addMember(db, { name: "QA Admin", email: "admin@example.test", password }, "admin");
    addMember(db, { name: "QA Member", email: "member@example.test", password });
    db.prepare("INSERT INTO metadata VALUES('preview','1')").run();
    server = createApp({ db, preview: true, previewToday: "2026-10-24" });
    server.listen(0, "127.0.0.1"); await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    const login = async email => (await (await fetch(`${base}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) })).json()).token;
    const admin = await login("admin@example.test"), member = await login("member@example.test");
    const post = async (token, body) => { const r = await fetch(`${base}/api/about`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
    const read = async () => (await (await fetch(`${base}/api/about`)).json()).text;

    await t.test("anyone can read; nothing is stored until an administrator saves", async () => {
      assert.equal(await read(), null);
    });
    await t.test("only administrators can save, and the text is validated", async () => {
      assert.equal((await post(null, { text: "x" })).status, 401);
      assert.equal((await post(member, { text: "x" })).status, 403);
      assert.equal((await post(admin, { text: "   " })).status, 400);
      assert.equal((await post(admin, { text: "x".repeat(6001) })).status, 400);
      assert.equal(await read(), null);
    });
    await t.test("saving and resetting are public to read and recorded", async () => {
      assert.equal((await post(admin, { text: "New **text**" })).status, 200);
      assert.equal(await read(), "New **text**");
      assert.equal((await post(admin, { reset: true })).status, 200);
      assert.equal(await read(), null);
      const log = db.prepare("SELECT value FROM metadata WHERE key LIKE 'about-audit:%' ORDER BY key").all().map(r => JSON.parse(r.value));
      assert.deepEqual(log.map(l => [l.action, l.actor]), [["edited", "QA Admin"], ["reset", "QA Admin"]]);
    });
  } finally {
    await new Promise(r => server ? server.close(r) : r()); db?.close(); rmSync(directory, { recursive: true, force: true });
  }
});
