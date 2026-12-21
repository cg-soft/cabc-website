import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openDatabase, addMember } from "./db.mjs";
import { partnershipGraph, communities } from "./partnership-graph.mjs";
import { layout } from "./public/network-page.mjs";
import { startServer, baseUrl, cleanup } from "./test-helpers.mjs";

const password = "Partnership-fixture-password-2026";
function fixture() {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-network-"));
  const db = openDatabase(path.join(directory, "club.sqlite"), true);
  const ids = {};
  for (const name of ["Ann Chen", "Bo Lee", "Cy Wu", "Di Fox", "Ed Ray", "Fay Kim", "-Guest-", "-Standby-"])
    ids[name] = addMember(db, { name, email: `${name.toLowerCase().replace(/\W+/g, "")}@example.test`, password }, "member");
  const game = (date) => Number(db.prepare("INSERT INTO games(date) VALUES(?)").run(date).lastInsertRowid);
  const pair = (g, a, b) => { db.prepare("INSERT INTO entries(game_id,member_id,partner_id) VALUES(?,?,?)").run(g, ids[a], ids[b]); db.prepare("INSERT INTO entries(game_id,member_id,partner_id) VALUES(?,?,?)").run(g, ids[b], ids[a]); };
  const g1 = game("2026-10-01"), g2 = game("2026-10-08"), g3 = game("2026-11-02");
  pair(g1, "Ann Chen", "Bo Lee"); pair(g2, "Ann Chen", "Bo Lee"); pair(g3, "Ann Chen", "Bo Lee");
  pair(g1, "Cy Wu", "Di Fox"); pair(g2, "Cy Wu", "Ed Ray");
  db.prepare("INSERT INTO entries(game_id,member_id,partner_id) VALUES(?,?,?)").run(g3, ids["Fay Kim"], ids["-Guest-"]);
  db.prepare("INSERT INTO entries(game_id,member_id,partner_id) VALUES(?,?,?)").run(g3, ids["Cy Wu"], ids["-Standby-"]);
  return { db, ids, directory };
}

test("the map counts past and upcoming games per pair and leaves placeholders out", () => {
  const { db, ids } = fixture();
  const graph = partnershipGraph(db, "2026-10-24", ids["Ann Chen"]);
  assert.equal(graph.nodes.length, 5, "Ann, Bo, Cy, Di and Ed; Fay's unnamed guest and Standby are not people");
  assert.equal(graph.edges.length, 3);
  assert.deepEqual(graph.edges.map(e => e.played + e.upcoming).sort(), [1, 1, 3]);
  const ann = graph.edges.find(e => e.played + e.upcoming === 3);
  assert.deepEqual([ann.played, ann.upcoming], [2, 1]);
  assert.equal(graph.nodes.filter(node => node.you).length, 1);
  assert.equal(graph.nodes.find(node => node.you).partners, 1);
  assert.equal(graph.groups, 2, "the Ann and Bo pair, and Cy with Di and Ed");
});

test("the map is anonymous: no names, ids or emails, and the numbering is shuffled each time", () => {
  const { db, ids } = fixture();
  const text = JSON.stringify(partnershipGraph(db, "2026-10-24", ids["Ann Chen"]));
  assert.doesNotMatch(text, /Ann|Chen|example|@|"id"|member/i);
  assert.deepEqual(Object.keys(partnershipGraph(db, "2026-10-24").nodes[0]).sort(), ["group", "partners", "you"]);
  const order = new Set();
  for (let i = 0; i < 30; i++) order.add(partnershipGraph(db, "2026-10-24", ids["Ann Chen"]).nodes.findIndex(node => node.you));
  assert.ok(order.size > 1, "the viewer's dot does not always get the same number");
  const fixed = partnershipGraph(db, "2026-10-24", ids["Ann Chen"], () => 0);
  assert.equal(fixed.nodes.length, 5);
});

test("groups follow who partners with whom", () => {
  const edges = [[0, 1], [1, 2], [0, 2], [3, 4], [4, 5], [3, 5], [2, 3]].map(([a, b]) => ({ a, b, played: 3, upcoming: 0 }));
  const groups = communities(6, edges);
  assert.equal(groups[0], groups[1]); assert.equal(groups[1], groups[2]);
  assert.equal(groups[3], groups[4]); assert.equal(groups[4], groups[5]);
  assert.notEqual(groups[0], groups[3]);
});

test("the layout is repeatable and stays inside the picture", () => {
  const nodes = Array.from({ length: 40 }, (_, i) => ({ group: i % 4, you: false, partners: 2 }));
  const edges = nodes.map((_, i) => ({ a: i, b: (i + 4) % 40, played: 1, upcoming: 1 })).concat(nodes.map((_, i) => ({ a: i, b: (i + 8) % 40, played: 2, upcoming: 0 })));
  const one = layout(nodes, edges), two = layout(nodes, edges);
  assert.deepEqual(one, two);
  for (const p of one) { assert.ok(p.x >= 0 && p.x <= 560 && p.y >= 0 && p.y <= 560); assert.ok(Number.isFinite(p.x + p.y)); }
});

test("any signed-in member can read the map; guests and signed-out visitors cannot", async t => {
  const { db, ids, directory } = fixture();
  db.prepare("INSERT INTO guest_accounts(member_id,invited_by,created_at,activated_at) VALUES(?,?,?,?)").run(ids["Fay Kim"], ids["Ann Chen"], "2026-10-01T00:00:00Z", "2026-10-01T00:00:00Z");
  const server = await startServer(db, {});
  t.after(async () => { await cleanup({ server, db, directory }); });
  const base = `${baseUrl(server)}/api`;
  const login = async email => (await (await fetch(`${base}/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) })).json()).token;
  const get = token => fetch(`${base}/partnerships`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  assert.equal((await get(null)).status, 401);
  const member = await get(await login("annchen@example.test"));
  assert.equal(member.status, 200);
  const body = await member.json();
  assert.equal(body.edges.length > 0, true);
  assert.equal(body.nodes.filter(node => node.you).length, 1);
  assert.equal((await get(await login("faykim@example.test"))).status, 403, "guests are limited to their own dates");
});

test("the View menu offers the Partnership map and the page module is served", () => {
  const app = readFileSync(new URL("./public/app.js", import.meta.url), "utf8");
  assert.match(app, /option\("network", "Partnership map"\)/);
  assert.match(readFileSync(new URL("./server.mjs", import.meta.url), "utf8"), /"\/network-page\.mjs": "network-page\.mjs"/);
});
