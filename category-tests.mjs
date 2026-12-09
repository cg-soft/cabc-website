import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { openDatabase, addMember } from "./db.mjs";
import { createApp } from "./server.mjs";
import { migrateGameCategories } from "./migrate.mjs";
import { categoriesAvailable, categoryLabel, gameTitle } from "./categories.mjs";
import { renderMail } from "./notifications.mjs";
import { registeredGamesCalendar } from "./icalendar.mjs";
import { upcomingPairs, describePairs } from "./pair-report.mjs";

const password = "Category-fixture-password-2026";
async function fixture(t, { migrated = true } = {}) {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-categories-"));
  const filename = path.join(directory, "club.sqlite");
  const db = openDatabase(filename, true);
  if (!migrated) db.exec("ALTER TABLE games DROP COLUMN category");
  addMember(db, { name: "Alex Chen", email: "alex@example.test", password }, "admin");
  addMember(db, { name: "Jamie Wu", email: "jamie@example.test", password }, "member");
  const server = createApp({ db }); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const request = async (route, { method = "GET", token, body } = {}) => {
    const response = await fetch(base + route, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, body: await response.json().catch(() => null) };
  };
  const login = async email => (await request("/login", { method: "POST", body: { email, password } })).body.token;
  const tokens = { admin: await login("alex@example.test"), jamie: await login("jamie@example.test") };
  t.after(async () => { server.closeAllConnections(); await new Promise(r => server.close(r)); db.close(); rmSync(directory, { recursive: true, force: true }); });
  return { db, request, tokens, filename };
}

test("new pairs dates default to Club game and can take any category; teams have none", async t => {
  const f = await fixture(t);
  const make = (date, body) => f.request("/games", { method: "POST", token: f.tokens.admin, body: { date, time: "11:30", ...body } });
  assert.equal((await make("2098-01-05", {})).body.category, "club-game");
  for (const [i, category] of ["championship", "appreciation", "stac"].entries()) {
    const made = await make(`2098-02-0${i + 1}`, { eventType: "pairs", category });
    assert.equal(made.status, 201);
    assert.equal(f.db.prepare("SELECT category FROM games WHERE id=?").get(made.body.id).category, category);
  }
  assert.equal((await make("2098-03-01", { category: "tournament" })).status, 400);
  assert.equal((await make("2098-03-02", { eventType: "teams", category: "stac" })).status, 400);
  const teams = await make("2098-03-03", { eventType: "teams" });
  assert.equal(teams.status, 201);
  assert.equal(f.db.prepare("SELECT category FROM games WHERE id=?").get(teams.body.id).category, "club-game");
  assert.equal((await f.request("/games", { method: "POST", token: f.tokens.jamie, body: { date: "2098-04-01", time: "11:30", category: "stac" } })).status, 403);
});

test("the category can be changed after creation and reaches the calendar", async t => {
  const f = await fixture(t);
  const made = await f.request("/games", { method: "POST", token: f.tokens.admin, body: { date: "2098-01-05", time: "11:30", name: "Monday" } });
  const id = made.body.id;
  const edit = async body => {
    const plan = await f.request(`/games/${id}/manage`, { token: f.tokens.admin });
    return f.request(`/games/${id}/manage`, { method: "PATCH", token: f.tokens.admin, body: { name: "Monday", date: "2098-01-05", time: "11:30", revision: plan.body.revision, ...body } });
  };
  const changed = await edit({ category: "championship" });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.category, "championship");
  assert.equal((await edit({ category: "bogus" })).status, 400);
  assert.equal((await edit({})).body.category, "championship");
  const calendar = await f.request("/calendar?month=2098-01", { token: f.tokens.jamie });
  assert.equal(calendar.body.categoriesAvailable, true);
  assert.equal(calendar.body.games.find(g => g.id === id).category, "championship");
  const teams = await f.request("/games", { method: "POST", token: f.tokens.admin, body: { date: "2098-01-12", time: "11:30", eventType: "teams" } });
  const plan = await f.request(`/games/${teams.body.id}/manage`, { token: f.tokens.admin });
  assert.equal((await f.request(`/games/${teams.body.id}/manage`, { method: "PATCH", token: f.tokens.admin,
    body: { name: "", date: "2098-01-12", time: "11:30", revision: plan.body.revision, category: "stac" } })).status, 400);
});

test("before the migration everything works as a plain club game and categories answer 503", async t => {
  const f = await fixture(t, { migrated: false });
  assert.equal(categoriesAvailable(f.db), false);
  const made = await f.request("/games", { method: "POST", token: f.tokens.admin, body: { date: "2098-01-05", time: "11:30" } });
  assert.equal(made.status, 201);
  assert.equal((await f.request("/games", { method: "POST", token: f.tokens.admin, body: { date: "2098-01-12", time: "11:30", category: "stac" } })).status, 503);
  const plan = await f.request(`/games/${made.body.id}/manage`, { token: f.tokens.admin });
  const body = { name: "", date: "2098-01-05", time: "11:30", revision: plan.body.revision };
  assert.equal((await f.request(`/games/${made.body.id}/manage`, { method: "PATCH", token: f.tokens.admin, body: { ...body, category: "stac" } })).status, 503);
  assert.equal((await f.request(`/games/${made.body.id}/manage`, { method: "PATCH", token: f.tokens.admin, body })).status, 200);
  const calendar = await f.request("/calendar?month=2098-01", { token: f.tokens.jamie });
  assert.equal(calendar.body.categoriesAvailable, false);
});

test("the migration adds the column once, keeps existing dates as club games and is repeatable", t => {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-category-migrate-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const filename = path.join(directory, "club.sqlite");
  const db = openDatabase(filename, true);
  db.exec("ALTER TABLE games DROP COLUMN category");
  db.prepare("INSERT INTO games(date,time,name,event_type) VALUES('2098-01-05','11:30','Old','pairs')").run();
  db.close();
  const first = migrateGameCategories(filename);
  assert.equal(first.applied, true);
  assert.deepEqual(first.before, first.after);
  assert.equal(migrateGameCategories(filename).applied, false);
  const check = new DatabaseSync(filename);
  assert.equal(check.prepare("SELECT category FROM games").get().category, "club-game");
  assert.equal(check.prepare("SELECT value FROM metadata WHERE key='migration:009-game-categories'").get() !== undefined, true);
  assert.throws(() => check.prepare("UPDATE games SET category='nope'").run());
  check.close();
});

test("labels, emails, calendar files and the pair report name non-default categories", () => {
  assert.equal(categoryLabel({ event_type: "pairs", category: "stac" }), "STAC");
  assert.equal(categoryLabel({ event_type: "pairs", category: "club-game" }), "");
  assert.equal(categoryLabel({ event_type: "teams", category: "stac" }), "");
  assert.equal(gameTitle({ name: "Finals", category: "championship" }), "Finals (Club championship)");
  assert.equal(gameTitle({ name: "", category: "appreciation" }), "Club appreciation game");
  assert.equal(gameTitle({ name: "", category: "club-game" }), "Club game");
  const mail = renderMail({ kind: "registered", memberName: "Jamie Wu", game: { id: 1, date: "2098-01-05", time: "11:30", name: "", category: "stac" }, partner: null }, "token");
  assert.match(mail.subject, /STAC/);
  const plain = renderMail({ kind: "registered", memberName: "Jamie Wu", game: { id: 1, date: "2098-01-05", time: "11:30", name: "" }, partner: null }, "token");
  assert.match(plain.subject, /Club game/);
  assert.match(registeredGamesCalendar([{ id: 1, date: "2098-01-05", time: "11:30", name: gameTitle({ name: "", category: "stac" }, "") }]), /SUMMARY:STAC/);
});

test("the pair report tags non-default categories", async t => {
  const f = await fixture(t);
  f.db.prepare("INSERT INTO games(date,time,name,event_type,category) VALUES('2098-01-05','11:30','','pairs','stac')").run();
  const text = describePairs(upcomingPairs(f.db, "2098-01-01"));
  assert.match(text, /\[STAC\]/);
});
