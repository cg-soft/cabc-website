import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { openDatabase, addMember } from "./db.mjs";
import { createApp } from "./server.mjs";
import { migrateGameTypes } from "./migrate.mjs";
import { GAME_TYPES, gameTypesAvailable, gameTypeLabel, gameTitle } from "./game-types.mjs";
import { renderMail } from "./notifications.mjs";
import { registeredGamesCalendar } from "./icalendar.mjs";
import { upcomingPairs, describePairs } from "./pair-report.mjs";

const password = "GameType-fixture-password-2026";
async function fixture(t, { migrated = true } = {}) {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-game-types-"));
  const filename = path.join(directory, "club.sqlite");
  const db = openDatabase(filename, true);
  if (!migrated) db.exec("ALTER TABLE games DROP COLUMN acbl_game_type");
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

test("the dropdown has the 14 agreed ACBL game types in order with ACBL spelling", () => {
  assert.deepEqual(Object.values(GAME_TYPES), ["Club Game", "Club Championship", "Club Appreciation", "Charity", "STaC", "Royal STaC",
    "Club Membership Game", "Junior Fund", "Educational Foundation", "Grass Roots FUNd", "International Fund",
    "Inter-Club Championship", "Unit Championship", "ACBL-wide Game"]);
  assert.equal(Object.keys(GAME_TYPES)[0], "club-game");
});

test("new dates default to Club Game; any type works for pairs and teams", async t => {
  const f = await fixture(t);
  const make = (date, body) => f.request("/games", { method: "POST", token: f.tokens.admin, body: { date, time: "11:30", ...body } });
  assert.equal((await make("2098-01-05", {})).body.gameType, "club-game");
  let day = 1;
  for (const type of Object.keys(GAME_TYPES).slice(1)) {
    for (const eventType of ["pairs", "teams"]) {
      const made = await make(`2098-${String(1 + Math.floor(day / 28)).padStart(2, "0")}-${String(1 + day % 28).padStart(2, "0")}`.replace(/^2098-01/, "2098-02"), { eventType, gameType: type });
      day++;
      assert.equal(made.status, 201, `${eventType} ${type}`);
      const row = f.db.prepare("SELECT acbl_game_type,event_type FROM games WHERE id=?").get(made.body.id);
      assert.deepEqual([row.acbl_game_type, row.event_type], [type, eventType]);
    }
  }
  assert.equal((await make("2099-03-01", { gameType: "tournament" })).status, 400);
  assert.equal((await make("2099-03-02", { gameType: "stac-old" })).status, 400);
  assert.equal((await f.request("/games", { method: "POST", token: f.tokens.jamie, body: { date: "2099-04-01", time: "11:30", gameType: "stac" } })).status, 403);
});

test("the game type can be changed after creation for pairs and teams, but Pairs or Teams cannot", async t => {
  const f = await fixture(t);
  const made = await f.request("/games", { method: "POST", token: f.tokens.admin, body: { date: "2098-01-05", time: "11:30", name: "Monday" } });
  const id = made.body.id;
  const edit = async (gameId, body, extra = {}) => {
    const plan = await f.request(`/games/${gameId}/manage`, { token: f.tokens.admin });
    return f.request(`/games/${gameId}/manage`, { method: "PATCH", token: f.tokens.admin, body: { name: "Monday", date: "2098-01-05", time: "11:30", revision: plan.body.revision, ...body } });
  };
  const changed = await edit(id, { gameType: "club-championship" });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.gameType, "club-championship");
  assert.equal((await edit(id, { gameType: "bogus" })).status, 400);
  assert.equal((await edit(id, {})).body.gameType, "club-championship");
  assert.equal((await edit(id, { eventType: "teams" })).status, 400);
  const calendar = await f.request("/calendar?month=2098-01", { token: f.tokens.jamie });
  assert.equal(calendar.body.gameTypesAvailable, true);
  assert.equal(calendar.body.games.find(g => g.id === id).acbl_game_type, "club-championship");
  const teams = await f.request("/games", { method: "POST", token: f.tokens.admin, body: { date: "2098-01-12", time: "11:30", eventType: "teams" } });
  const plan = await f.request(`/games/${teams.body.id}/manage`, { token: f.tokens.admin });
  const result = await f.request(`/games/${teams.body.id}/manage`, { method: "PATCH", token: f.tokens.admin,
    body: { name: "", date: "2098-01-12", time: "11:30", revision: plan.body.revision, gameType: "charity" } });
  assert.deepEqual([result.status, result.body.gameType, result.body.eventType], [200, "charity", "teams"]);
});

test("before the migration everything works as a plain Club Game and types answer 503", async t => {
  const f = await fixture(t, { migrated: false });
  assert.equal(gameTypesAvailable(f.db), false);
  const made = await f.request("/games", { method: "POST", token: f.tokens.admin, body: { date: "2098-01-05", time: "11:30" } });
  assert.equal(made.status, 201);
  assert.equal((await f.request("/games", { method: "POST", token: f.tokens.admin, body: { date: "2098-01-12", time: "11:30", gameType: "stac" } })).status, 503);
  const plan = await f.request(`/games/${made.body.id}/manage`, { token: f.tokens.admin });
  const body = { name: "", date: "2098-01-05", time: "11:30", revision: plan.body.revision };
  assert.equal((await f.request(`/games/${made.body.id}/manage`, { method: "PATCH", token: f.tokens.admin, body: { ...body, gameType: "stac" } })).status, 503);
  assert.equal((await f.request(`/games/${made.body.id}/manage`, { method: "PATCH", token: f.tokens.admin, body })).status, 200);
  assert.equal((await f.request("/calendar?month=2098-01", { token: f.tokens.jamie })).body.gameTypesAvailable, false);
});

test("the migration adds the column once, keeps existing dates as Club Game and is repeatable", t => {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-game-type-migrate-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const filename = path.join(directory, "club.sqlite");
  const db = openDatabase(filename, true);
  db.exec("ALTER TABLE games DROP COLUMN acbl_game_type");
  db.prepare("INSERT INTO games(date,time,name,event_type) VALUES('2098-01-05','11:30','Old','pairs')").run();
  db.close();
  const first = migrateGameTypes(filename);
  assert.equal(first.applied, true);
  assert.deepEqual(first.before, first.after);
  assert.equal(migrateGameTypes(filename).applied, false);
  const check = new DatabaseSync(filename);
  assert.equal(check.prepare("SELECT acbl_game_type FROM games").get().acbl_game_type, "club-game");
  assert.ok(check.prepare("SELECT value FROM metadata WHERE key='migration:009-game-types'").get());
  assert.throws(() => check.prepare("UPDATE games SET acbl_game_type='nope'").run());
  check.close();
});

test("labels, emails, calendar files and the pair report name non-default types", async t => {
  assert.equal(gameTypeLabel({ acbl_game_type: "stac" }), "STaC");
  assert.equal(gameTypeLabel({ acbl_game_type: "club-game" }), "");
  assert.equal(gameTypeLabel({ acbl_game_type: "charity", event_type: "teams" }), "Charity");
  assert.equal(gameTitle({ name: "Finals", acbl_game_type: "club-championship" }), "Finals (Club Championship)");
  assert.equal(gameTitle({ name: "", acbl_game_type: "club-appreciation" }), "Club Appreciation");
  assert.equal(gameTitle({ name: "", acbl_game_type: "club-game" }), "Club game");
  const mail = renderMail({ kind: "registered", memberName: "Jamie Wu", game: { id: 1, date: "2098-01-05", time: "11:30", name: "", acbl_game_type: "stac" }, partner: null }, "token");
  assert.match(mail.subject, /STaC/);
  assert.match(renderMail({ kind: "registered", memberName: "Jamie Wu", game: { id: 1, date: "2098-01-05", time: "11:30", name: "" }, partner: null }, "token").subject, /Club game/);
  assert.match(registeredGamesCalendar([{ id: 1, date: "2098-01-05", time: "11:30", name: gameTitle({ name: "", acbl_game_type: "stac" }, "") }]), /SUMMARY:STaC/);
  const f = await fixture(t);
  f.db.prepare("INSERT INTO games(date,time,name,event_type,acbl_game_type) VALUES('2098-01-05','11:30','','teams','charity')").run();
  assert.match(describePairs(upcomingPairs(f.db, "2098-01-01")), /\[teams\] \[Charity\]/);
});
