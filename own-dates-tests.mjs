import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import { once } from "node:events";
import { openDatabase, addMember, hashToken } from "./db.mjs";
import { createApp } from "./server.mjs";
import * as printing from "./public/print.mjs";
import * as panelsModule from "./public/panels.mjs";
import * as calendarModule from "./public/calendar.mjs";

test("upcoming member assignments span months with role-scoped reads and live updates", async t => {
  const dir = mkdtempSync(path.join(tmpdir(), "cabc-own-dates-"));
  let db, server;
  try {
    db = openDatabase(path.join(dir, "club.sqlite"), true);
    db.exec("INSERT INTO metadata VALUES('preview','1')");
    const member = name => addMember(db, { name, email: `${name.replace(/\W/g, "")}@example.test`, password: "Own-dates-fixture-12345" });
    const alice = member("Alice"), bob = member("Bob"), empty = member("No dates");
    const carol = member("Carol"), dave = member("Dave");
    const admin = addMember(db, { name: "Admin", email: "admin@example.test", password: "Own-dates-fixture-12345" }, "admin");
    const guest = member("-Guest-"), standby = member("-Standby-"), unavailable = member("-Unavailable-");
    const game = db.prepare("INSERT INTO games(id,date,time,name,event_type) VALUES(?,?,'11:30',?,?)");
    for (const [id, date, type] of [[1, "2026-10-23", "pairs"], [2, "2026-10-24", "pairs"],
      [3, "2026-11-05", "teams"], [4, "2026-11-12", "pairs"], [5, "2027-01-07", "pairs"], [6, "2027-01-14", "pairs"]])
      game.run(id, date, `Game ${id}`, type);
    const entry = db.prepare("INSERT INTO entries VALUES(?,?,?)");
    entry.run(1, alice, null); entry.run(2, alice, null);
    entry.run(3, alice, bob); entry.run(3, bob, alice);
    entry.run(3, carol, dave); entry.run(3, dave, carol);
    entry.run(4, alice, guest); entry.run(5, alice, standby); entry.run(6, alice, unavailable);
    entry.run(2, admin, null);
    for (const id of [alice, bob, carol, dave])
      db.prepare("INSERT INTO team_members(game_id,member_id,team_id) VALUES(?,?,?)").run(3, id, "qa-team");
    const tokens = new Map([alice, bob, empty, admin].map(id => [id, id.toString(16).padStart(64, "0")]));
    for (const [id, token] of tokens)
      db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(hashToken(token), id, Date.now() + 3600000);
    server = createApp({ db, preview: true, previewToday: "2026-10-24" });
    server.listen(0, "127.0.0.1"); await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const get = async (id, month = "2026-10") => {
      const response = await fetch(`${base}/calendar?month=${month}`, { headers: { Authorization: `Bearer ${tokens.get(id)}` } });
      const body = await response.json();
      assert.equal(response.status, 200, JSON.stringify(body));
      return body;
    };
    await t.test("ordinary member gets all current assignments, never other members' rows", async () => {
      const result = await get(alice);
      assert.deepEqual(result.memberAssignments.map(r => r.gameId), [2, 3, 4, 5, 6]);
      assert.ok(result.memberAssignments.every(r => r.memberId === alice));
      assert.equal(result.memberAssignments[1].partnerName, "Bob");
      assert.equal(result.memberAssignments[1].teamId, "qa-team");
      assert.deepEqual(result.memberAssignments.slice(2).map(r => r.partnerId), [guest, standby, unavailable]);
      assert.ok(result.memberAssignments.every(r => !("email" in r) && !("password" in r)));
      assert.deepEqual((await get(alice, "2026-11")).memberAssignments, result.memberAssignments);
      assert.deepEqual((await get(bob)).memberAssignments.map(r => r.gameId), [3]);
    });
    await t.test("administrator can render any acting member from the same response", async () => {
      const rows = (await get(admin)).memberAssignments;
      assert.deepEqual([...new Set(rows.map(r => r.memberId))].sort((a, b) => a - b), [alice, bob, carol, dave, admin].sort((a, b) => a - b));
      assert.equal(rows.filter(r => r.memberId === alice).length, 5);
    });
    await t.test("no assignments is an explicit empty array", async () => {
      assert.deepEqual((await get(empty)).memberAssignments, []);
    });
    await t.test("cancellation and re-registration immediately update the list", async () => {
      const headers = { Authorization: `Bearer ${tokens.get(alice)}`, "Content-Type": "application/json" };
      const removed = await fetch(`${base}/games/2/entry`, { method: "DELETE", headers });
      assert.equal(removed.status, 200);
      assert.deepEqual((await get(alice)).memberAssignments.map(r => r.gameId), [3, 4, 5, 6]);
      const added = await fetch(`${base}/games/2/entry`, { method: "POST", headers, body: JSON.stringify({ partnerId: null }) });
      assert.equal(added.status, 200);
      assert.deepEqual((await get(alice)).memberAssignments.map(r => r.gameId), [2, 3, 4, 5, 6]);
    });
    await t.test("every upcoming game is listed for every month so open dates can be found", async () => {
      for (const id of [alice, bob, empty]) {
        const october = (await get(id)).upcomingGames, november = (await get(id, "2026-11")).upcomingGames;
        assert.deepEqual(october.map(g => g.gameId), [2, 3, 4, 5, 6]);
        assert.deepEqual(november, october);
      }
      const first = (await get(empty)).upcomingGames[0];
      assert.deepEqual(Object.keys(first).sort(), ["acbl_game_type", "date", "eventType", "gameId", "gameName", "guestsAllowed", "online", "time"]);
    });
    await t.test("upcoming entries list who is registered, without partner details, for every member", async () => {
      for (const id of [alice, empty]) {
        const rows = (await get(id)).upcomingEntries;
        assert.ok(rows.length > 0);
        for (const row of rows) assert.deepEqual(Object.keys(row).sort(), ["gameId", "memberId"]);
      }
    });
    await t.test("anonymous calendar read is denied", async () => {
      assert.equal((await fetch(`${base}/calendar`)).status, 401);
    });
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    db?.close(); rmSync(dir, { recursive: true, force: true });
  }
});

function browserModel() {
  const handlers = {}, nodes = {};
  const node = () => ({ innerHTML: "", setAttribute() {}, getAttribute() { return "false"; }, addEventListener() {}, replaceChildren() { this.innerHTML = ""; }, querySelector() { return {}; } });
  const app = node(); app.querySelector = () => node();
  const document = {
    activeElement: null, querySelector: selector => selector === "#app" ? app : nodes[selector] ||= node(),
    addEventListener: (name, handler) => { handlers[name] = handler; }
  };
  const location = { hash: "#calendar" };
  const sandbox = { document, location, window: { addEventListener() {} }, panelsModule, calendarModule };
  const source = readFileSync(new URL("./public/app.js", import.meta.url), "utf8");
  vm.runInNewContext(source.replace("  route();\n})();",
    "  window.model = { state, calendarShell, resetToDefault, location, printContext, danceCard, drawCalendar };\n  buildScreens({ panels: panelsModule, calendar: calendarModule });\n  Object.assign(window.model, { gameTypesPanel: panels.gameTypesPanel, openDatesPanel: panels.openDatesPanel, ownDatesPanel: panels.ownDatesPanel, wildcardPanel: panels.wildcardPanel });\n})();"), sandbox);
  const model = sandbox.window.model;
  // The print code is its own module; the page hands it the same context the browser would.
  model.planDancecard = printing.planDancecard;
  model.dancecardPrintHtml = (card, filter) => printing.dancecardPrintHtml(model.printContext(), card, filter);
  Object.assign(model.state, { user: { id: 1, name: "Alice <QA>", role: "member" }, month: "2026-10", selected: "2026-10-24",
    calendar: { today: "2026-10-24", months: ["2026-10"], members: [{ id: 1, name: "Alice <QA>", active: 1 }, { id: 2, name: "Bob", active: 1 }],
      games: [{ id: 1, date: "2026-10-24", time: "11:30", name: "", event_type: "pairs" }], entries: [], teams: [],
      wildcards: [{ id: 3, name: "-Standby-", type: "standby", schedule: [] }],
      memberAssignments: [
        { gameId: 1, date: "2026-10-24", time: "11:30", gameName: "<Game>", eventType: "pairs", memberId: 1, partnerId: null },
        { gameId: 2, date: "2027-01-01", time: "11:30", gameName: "Future team", eventType: "teams", memberId: 1, partnerId: 2, partnerName: "Bob & QA", teamId: "team" },
        { gameId: 3, date: "2027-01-02", time: "11:30", gameName: "Standby", eventType: "pairs", memberId: 1, partnerId: 3 },
        { gameId: 4, date: "2026-10-23", time: "11:30", gameName: "Past", memberId: 1 },
        { gameId: 5, date: "2026-10-24", time: "11:30", gameName: "Other member", memberId: 2 }
      ] }
  });
  return { ...model, handlers, nodes, location };
}

test("My Own Dates renders escaped cross-month statuses without past or other-member entries", () => {
  const model = browserModel(), html = model.ownDatesPanel();
  assert.match(html, /Alice &lt;QA&gt;/); assert.match(html, /&lt;Game&gt;/);
  assert.match(html, /Bob &amp; QA/); assert.match(html, /Team formed/);
  assert.match(html, /On standby/); assert.match(html, /partner needed/);
  assert.match(html, /2027/);
  assert.equal((html.match(/data-action="pane-select"/g) || []).length, 3);
  assert.doesNotMatch(html, />Past<|>Other member</);
});

test("My Own Dates distinguishes empty schedules from an older backend", () => {
  const model = browserModel();
  model.state.calendar.memberAssignments = [];
  assert.match(model.ownDatesPanel(), /No assignments for today or later/);
  delete model.state.calendar.memberAssignments;
  assert.match(model.ownDatesPanel(), /updated server is running/);
  assert.doesNotMatch(model.ownDatesPanel(), /No assignments/);
});

test("dance card renders unnumbered single-line pairs and two pair lines per team", () => {
  const model = browserModel();
  model.state.calendar.entries = [
    { game_id: 1, member_id: 1, partner_id: 2, name: "Alice <QA>" },
    { game_id: 1, member_id: 2, partner_id: 1, name: "Bob" },
    { game_id: 1, member_id: 4, partner_id: 5, name: "Casey" },
    { game_id: 1, member_id: 5, partner_id: 4, name: "Morgan" }
  ];
  model.state.calendar.members.push({ id: 4, name: "Casey" }, { id: 5, name: "Morgan" });
  const pairs = model.danceCard();
  assert.match(pairs, /<li>Alice &lt;QA&gt; \+ Bob<\/li>/);
  assert.match(pairs, /<li>Casey \+ Morgan<\/li>/);
  model.state.calendar.games[0].event_type = "teams";
  model.state.calendar.teams = [{ id: "qa", game_id: 1, memberIds: [1, 2, 4, 5] }];
  const team = model.danceCard().match(/<ol class="team-list">([\s\S]*?)<\/ol>/)?.[1];
  assert.ok(team);
  assert.equal((team.match(/<p>/g) || []).length, 2);
  assert.match(team, /<p>Alice &lt;QA&gt; \+ Bob<\/p>/);
  assert.match(team, /<p>Casey \+ Morgan<\/p>/);
  model.state.calendar.teams = [];
  assert.match(model.danceCard(), /<li>Alice &lt;QA&gt; \+ Bob<\/li>/);
  const css = readFileSync(new URL("./public/style.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /counter-(?:reset|increment):pairs|counter\(pairs/);
  for (const selector of ["\\.pairs li", "\\.team-item p"])
    assert.match(css, new RegExp(`${selector}\\{[^}]*white-space:nowrap;overflow-x:auto`));
});

test("Show assignment lists omit weekday prefixes and numbered gutters and keep time unwrapped", () => {
  const model = browserModel();
  model.state.calendar.wildcards[0].schedule = [{
    gameId: 1, date: "2026-10-24", time: "11:30", gameName: "Game",
    eventType: "pairs", memberName: "Alice"
  }];
  model.state.view = 3;
  for (const html of [model.ownDatesPanel(), model.wildcardPanel()]) {
    const dates = [...html.matchAll(/<span class="jump-date">([\s\S]*?)<\/span><\/span>/g)];
    assert.ok(dates.length);
    for (const [, date] of dates) {
      assert.match(date, /<span>11:30 am$/);
      assert.doesNotMatch(date, /\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b| · /);
    }
  }
  const css = readFileSync(new URL("./public/style.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /counter-(?:reset|increment):jumps|counter\(jumps/);
  assert.match(css, /\.wildcard-schedule\{[^}]*table-layout:fixed/);
  assert.match(css, /\.schedule-date-column\{width:88px/);
  assert.match(css, /\.jump-date span\{[^}]*white-space:nowrap/);
  assert.match(css, /\.jump-date strong\{[^}]*white-space:nowrap/);
  assert.match(css, /\.jump-date\{[^}]*flex-shrink:0/);
});

test("own and wildcard schedules group chronological rows into one aligned table per year", () => {
  const model = browserModel();
  model.state.calendar.memberAssignments.reverse();
  model.state.view = 3;
  model.state.calendar.wildcards[0].schedule = [
    { gameId: 3, date: "2027-02-12", time: "12:30", gameName: "Next year", eventType: "pairs", memberName: "Alice <QA>" },
    { gameId: 1, date: "2026-10-24", time: "11:30", gameName: "This year", eventType: "pairs", memberName: "Alice <QA>" },
    { gameId: 2, date: "2027-01-01", time: "11:30", gameName: "New year", eventType: "teams", memberName: "Bob" }
  ];
  for (const html of [model.ownDatesPanel(), model.wildcardPanel()]) {
    assert.equal((html.match(/<table class="wildcard-schedule"/g) || []).length, 2);
    assert.equal((html.match(/<caption><h3>2026<\/h3><\/caption>/g) || []).length, 1);
    assert.equal((html.match(/<caption><h3>2027<\/h3><\/caption>/g) || []).length, 1);
    assert.ok(html.indexOf("2026</h3>") < html.indexOf("2027</h3>"));
    const dates = [...html.matchAll(/<span class="jump-date"><strong>(.*?)<\/strong>/g)].map(match => match[1]);
    assert.equal(dates[0], "Oct 24");
    assert.ok(dates.every(date => !/\d{4}/.test(date)));
    assert.match(html, /<th scope="col">Date and time<\/th>/);
    assert.match(html, /aria-label="[^"]*2027/);
    assert.doesNotMatch(html, /Alice <QA>/);
  }
  const wildcard = model.wildcardPanel();
  assert.ok(wildcard.indexOf('data-jump="2027-01-01"') < wildcard.indexOf('data-jump="2027-02-12"'));
});

test("Show panels use single concise headings and omit wildcard assignment counts", () => {
  const model = browserModel();
  const own = model.ownDatesPanel();
  assert.match(own, /<h2>Your schedule<\/h2>/);
  assert.doesNotMatch(own, /<h2>My Own Dates|class="eyebrow"/);
  model.state.view = 3;
  for (const [type, title] of Object.entries({
    standby: "Standby Schedule", unavailable: "Dates marked Unavailable", guest: "Guest Schedule"
  })) {
    model.state.calendar.wildcards[0].type = type;
    model.state.calendar.wildcards[0].schedule = [{
      gameId: 1, date: "2026-10-24", time: "11:30", gameName: "Game",
      eventType: "teams", memberName: "Alice"
    }];
    const html = model.wildcardPanel();
    assert.match(html, new RegExp(`<h2>${title}</h2>`));
    assert.doesNotMatch(html, /Placeholder schedule|Upcoming assignments|1 assignment/);
    assert.match(html, /Team event/);
    assert.match(html, /Alice/);
  }
});

test("View menu shows each schedule as a single pane, keeps it for Acting for, and returns to the calendar", () => {
  const model = browserModel();
  model.state.calendar.wildcards = [];
  model.drawCalendar();
  assert.match(model.nodes["#calendar-content"].innerHTML, /calendar-grid/);
  assert.doesNotMatch(model.nodes["#calendar-content"].innerHTML, /show-filter|data-view/);
  const select = { value: "own" };
  const choose = value => { select.value = value; model.handlers.change({ target: { closest: selector => selector.includes("data-view") ? select : null } }); };
  choose("own");
  assert.equal(model.state.view, "own");
  const pane = model.nodes["#calendar-content"].innerHTML;
  assert.match(pane, /schedule-pane/); assert.match(pane, /Your schedule/);
  assert.doesNotMatch(pane, /calendar-grid|month-nav/);
  model.state.user.role = "admin"; model.state.calendar.registrationRevisions = {};
  const acting = { value: "2" };
  model.handlers.change({ target: { closest: selector => selector.includes("data-acting") ? acting : null } });
  assert.equal(model.state.view, "own");
  assert.equal(model.state.actingMemberId, 2);
  assert.match(model.ownDatesPanel(), /Other member/);
  choose("calendar");
  assert.equal(model.state.view, null);
  assert.match(model.nodes["#calendar-content"].innerHTML, /calendar-grid/);
});

test("View menu lists schedules and member pages, and other pages navigate by hash", () => {
  const model = browserModel();
  const select = { value: "roster" };
  model.handlers.change({ target: { closest: selector => selector.includes("data-view") ? select : null } });
  assert.equal(model.location.hash, "#roster");
  model.location.hash = "#calendar"; select.value = "w3";
  model.handlers.change({ target: { closest: selector => selector.includes("data-view") ? select : null } });
  assert.equal(model.state.view, 3);
  assert.match(model.nodes["#calendar-content"].innerHTML, /schedule-pane/);
});

test("Open Dates lists upcoming games the member has no entry for, and refuses a partial list", () => {
  const model = browserModel();
  model.state.calendar.upcomingGames = [
    { gameId: 1, date: "2026-10-24", time: "11:30", gameName: "Registered today", eventType: "pairs" },
    { gameId: 6, date: "2026-10-26", time: "11:30", gameName: "Open <one>", eventType: "pairs" },
    { gameId: 7, date: "2027-01-04", time: "11:30", gameName: "Open team", eventType: "teams", acbl_game_type: "stac" },
    { gameId: 3, date: "2027-01-02", time: "11:30", gameName: "Standby counts", eventType: "pairs" }
  ];
  const html = model.openDatesPanel();
  assert.match(html, /Open &lt;one&gt;/); assert.match(html, /Open team/); assert.match(html, /Team event · STaC/);
  assert.doesNotMatch(html, /Registered today|Standby counts/);
  assert.equal((html.match(/data-action="pane-select"/g) || []).length, 2);
  assert.match(html, /<h3>2026<\/h3>[\s\S]*<h3>2027<\/h3>/);
  model.state.calendar.upcomingGames = model.state.calendar.upcomingGames.filter(g => g.gameId === 1 || g.gameId === 3);
  assert.match(model.openDatesPanel(), /registered for every upcoming date/);
  delete model.state.calendar.upcomingGames;
  assert.match(model.openDatesPanel(), /unavailable until the updated server/);
  model.state.calendar.upcomingGames = [{ gameId: 6, date: "2026-10-26", time: "11:30", gameName: "Open", eventType: "pairs" }];
  const select = { value: "open" };
  model.handlers.change({ target: { closest: selector => selector.includes("data-view") ? select : null } });
  assert.equal(model.state.view, "open");
  assert.match(model.nodes["#calendar-content"].innerHTML, /Dates to register/);
});

test("Game Types lists upcoming games by ACBL type for administrators only", () => {
  const model = browserModel();
  model.state.user.role = "admin";
  model.state.calendar.upcomingGames = [
    { gameId: 1, date: "2026-10-23", time: "11:30", gameName: "Past", eventType: "pairs", acbl_game_type: "stac" },
    { gameId: 6, date: "2026-10-26", time: "11:30", gameName: "Plain", eventType: "pairs" },
    { gameId: 7, date: "2027-01-04", time: "11:30", gameName: "Big <one>", eventType: "teams", acbl_game_type: "stac" },
    { gameId: 8, date: "2027-01-11", time: "11:30", gameName: "Another", eventType: "pairs", acbl_game_type: "stac" }
  ];
  let html = model.gameTypesPanel();
  assert.match(html, /<option value="all" selected>All types/); assert.match(html, /Plain/); assert.match(html, /Club Game/); assert.doesNotMatch(html, />Past</);
  assert.match(html, /data-action="pane-select"/); assert.doesNotMatch(html, /own-date-jump/);
  model.state.gameTypeFilter = "stac";
  html = model.gameTypesPanel();
  assert.match(html, /<option value="stac" selected>STaC/); assert.match(html, /Big &lt;one&gt;/); assert.match(html, /Team event · STaC/); assert.doesNotMatch(html, /Plain/);
  model.state.gameTypeFilter = "charity";
  assert.match(model.gameTypesPanel(), /No upcoming games of this type/);
  delete model.state.calendar.upcomingGames;
  assert.match(model.gameTypesPanel(), /unavailable until the updated server/);
  model.state.calendar.upcomingGames = [];
  const view = { value: "types" };
  model.handlers.change({ target: { closest: selector => selector.includes("data-view") ? view : null } });
  assert.equal(model.state.view, "types");
  assert.match(model.nodes["#calendar-content"].innerHTML, /Games by ACBL type/);
  const filter = { value: "stac" };
  model.handlers.change({ target: { value: "stac", closest: selector => selector.includes("data-game-type-filter") ? filter : null } });
  assert.equal(model.state.gameTypeFilter, "stac");
  model.state.user.role = "member";
  model.state.view = "types"; model.drawCalendar();
  assert.equal(model.state.view, null);
});

test("Open Dates offers possible partners with dates in common and filters to them", () => {
  const model = browserModel();
  model.state.calendar.members = [{ id: 1, name: "Alice", active: 1 }, { id: 2, name: "Bob", active: 1 }, { id: 13, name: "Cara", active: 1 }, { id: 14, name: "Dan", active: 1 }, { id: 15, name: "Old", active: 0 }];
  model.state.calendar.memberAssignments = [];
  model.state.calendar.upcomingGames = [6, 7, 8].map(n => ({ gameId: n, date: `2026-11-0${n - 5}`, time: "11:30", gameName: `G${n}`, eventType: "pairs" }));
  model.state.calendar.upcomingEntries = [{ gameId: 6, memberId: 2 }, { gameId: 7, memberId: 2 }, { gameId: 6, memberId: 13 }, { gameId: 6, memberId: 14 }, { gameId: 7, memberId: 14 }, { gameId: 8, memberId: 14 }];
  let html = model.openDatesPanel();
  assert.match(html, /<option value="">Anyone/); assert.match(html, /Bob \(1 date in common\)/); assert.match(html, /Cara \(2 dates in common\)/);
  assert.doesNotMatch(html, /Dan|Old/);
  assert.ok(html.indexOf("Cara") < html.indexOf("Bob"));
  model.handlers.change({ target: { value: "13", closest: selector => selector.includes("data-open-partner") ? {} : null } });
  html = model.openDatesPanel();
  assert.equal((html.match(/data-action="pane-select"/g) || []).length, 2);
  assert.match(html, /<option value="13" selected>/); assert.match(html, /G7/); assert.match(html, /G8/); assert.doesNotMatch(html, /G6/);
  delete model.state.calendar.upcomingEntries;
  assert.doesNotMatch(model.openDatesPanel(), /Possible partner/);
});

test("registration pane pre-selects the partner chosen in Open Dates for that date only", () => {
  const model = browserModel();
  const game = model.state.calendar.games[0];
  model.state.calendar.entries = [];
  model.state.calendar.members = [{ id: 1, name: "Alice", active: 1 }, { id: 12, name: "Bob", active: 1 }, { id: 13, name: "Cara", active: 1 }];
  model.state.selected = game.date;
  assert.doesNotMatch(model.danceCard(), /selected>/);
  model.state.partnerPrefill = { date: game.date, memberId: 13 };
  assert.match(model.danceCard(), /<option value="13" selected>Cara<\/option>/);
  assert.match(model.danceCard(), /<option value="12">Bob<\/option>/);
  model.state.partnerPrefill = { date: "2030-01-01", memberId: 13 };
  assert.doesNotMatch(model.danceCard(), /selected>/);
});

test("Dance card print plans pages by font size and lists every date, with partners and grey blanks", () => {
  const model = browserModel();
  const games = n => Array.from({ length: n }, (_, i) => ({ gameId: 100 + i, date: `2027-${String(1 + Math.floor(i / 5)).padStart(2, "0")}-${String(1 + (i % 5) * 5).padStart(2, "0")}`, time: "11:30", gameName: i % 5 === 0 ? "Club <Day>" : "", eventType: "pairs" }));
  const small = model.planDancecard(games(30));
  assert.equal(small.pages.length, 1); assert.equal(small.pages[0].length, 30); assert.ok(small.size <= 14 && small.size >= 9);
  const large = model.planDancecard(games(120));
  assert.ok(large.pages.length >= 2); assert.equal(large.pages.flat().length, 120);
  assert.ok(large.size >= 9 && large.size <= 14);
  const counts = large.pages.map(page => page.length);
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 20, `pages roughly even: ${counts}`);
  for (const page of large.pages) assert.equal(new Set(page.map(g => g.date.slice(0, 7))).size > 0, true);
  const month = page => new Set(page.map(g => g.date.slice(0, 7)));
  for (let i = 1; i < large.pages.length; i++) for (const m of month(large.pages[i])) assert.ok(!month(large.pages[i - 1]).has(m), "months stay together");
  assert.equal(JSON.stringify(model.planDancecard([]).pages), "[[]]");
  model.state.calendar.members = [{ id: 1, name: "Alice", active: 1 }, { id: 12, name: "Bob <B>", active: 1 }];
  model.state.calendar.today = "2026-12-20";
  model.state.calendar.upcomingGames = [
    { gameId: 1, date: "2026-12-14", time: "11:30", gameName: "Past", eventType: "pairs" },
    { gameId: 6, date: "2026-12-28", time: "11:30", gameName: "Monday", eventType: "pairs" },
    { gameId: 7, date: "2027-01-04", time: "11:30", gameName: "", eventType: "teams", acbl_game_type: "stac" },
    { gameId: 8, date: "2027-01-11", time: "11:30", gameName: "Open <one>", eventType: "pairs" }
  ];
  model.state.calendar.memberAssignments = [
    { gameId: 6, memberId: 1, partnerId: 12, partnerName: "Bob <B>", date: "2026-12-28", time: "11:30" },
    { gameId: 8, memberId: 1, partnerId: null, partnerName: null, date: "2027-01-11", time: "11:30" }
  ];
  model.state.calendar.wildcards.push({ id: 4, name: "-Unavailable-", type: "unavailable", schedule: [] });
  model.state.calendar.memberAssignments[1] = { gameId: 8, memberId: 1, partnerId: 4, partnerName: "-Unavailable-", date: "2027-01-11", time: "11:30" };
  const hatched = model.dancecardPrintHtml();
  assert.match(hatched, /<li class="dc-run"><div class="dc-row"><span class="dc-date">Jan 11<\/span><span class="dc-struck"><\/span><\/div><svg class="dc-slash"/);
  model.state.calendar.memberAssignments[1] = { gameId: 8, memberId: 1, partnerId: null, partnerName: null, date: "2027-01-11", time: "11:30" };
  const html = model.dancecardPrintHtml();
  assert.match(html, /Dancecard for 2026/); assert.match(html, /Dancecard for 2027/);
  assert.match(html, /<span class="dc-date">Dec 28<\/span><span class="dc-partner">Bob &lt;B&gt;<\/span>/);
  assert.match(html, /<span class="dc-date">Jan 4<\/span><span class="dc-blank">Monday · Team event · STaC<\/span>/);
  assert.match(html, /<span class="dc-blank">Open &lt;one&gt; · Pairs<\/span>/);
  assert.doesNotMatch(html, /Past/);
  assert.equal((html.match(/class="dc-month"/g) || []).length, 2);
  model.state.calendar.upcomingGames.push({ gameId: 9, date: "2027-01-18", time: "11:30", gameName: "", eventType: "pairs" }, { gameId: 10, date: "2027-02-01", time: "11:30", gameName: "", eventType: "pairs" });
  model.state.calendar.memberAssignments.push(...[8, 9, 10].map(g => ({ gameId: g, memberId: 1, partnerId: 4, partnerName: "-Unavailable-", date: "x", time: "11:30" })));
  model.state.calendar.memberAssignments.splice(1, 1);
  const runs = model.dancecardPrintHtml().match(/<li class="dc-run[^>]*>(.*?)<\/li>/g);
  assert.equal(runs.length, 2); assert.equal((runs[0].match(/dc-row/g) || []).length, 2); assert.equal((runs[1].match(/dc-row/g) || []).length, 1);
  model.state.calendar.memberAssignments[1] = { gameId: 8, memberId: 1, partnerId: 4, partnerName: "-Unavailable-", date: "2027-01-11", time: "11:30" };
  assert.doesNotMatch(model.dancecardPrintHtml(null, "all"), /dc-slash|dc-struck/);
  assert.match(model.dancecardPrintHtml(), /dc-slash/);
  model.state.calendar.memberAssignments[1] = { gameId: 8, memberId: 1, partnerId: null, partnerName: null, date: "2027-01-11", time: "11:30" };
  const typed = model.dancecardPrintHtml(null, "stac");
  assert.match(typed, /STaC games for 2027/); assert.doesNotMatch(typed, /Dec 28|Jan 11/);
  assert.match(typed, /<span class="dc-date">Jan 4<\/span><span class="dc-partner"><span class="dc-desc">Team event · STaC<\/span><\/span>/);
  assert.match(model.dancecardPrintHtml(null, "all"), /All games for 2026/);
  assert.match(model.dancecardPrintHtml(null, "all"), /<span class="dc-desc">Monday<\/span><span class="dc-desc">Pairs<\/span>/);
  const wrapped = model.dancecardPrintHtml(null, "all");
  assert.match(wrapped, /<ul class="dc-rows dc-wrap">/); assert.doesNotMatch(model.dancecardPrintHtml(), /dc-wrap/);
  const longItems = Array.from({ length: 30 }, (_, i) => ({ date: `2027-0${1 + Math.floor(i / 10)}-${String(i % 10 + 1).padStart(2, "0")}` }));
  assert.ok(model.planDancecard(longItems, () => ["x".repeat(200), "y"]).size < model.planDancecard(longItems).size);
  // A month may run over into the second column, so the page is sized for half of all its rows and month gaps.
  const months3 = [1, 2, 3].flatMap(m => [1, 2, 3, 4].map(d => ({ date: `2027-0${m}-0${d}` })));
  const one = model.planDancecard(months3);
  assert.equal(one.pages.length, 1);
  assert.ok(Math.abs(one.size - Math.min(14, 650 / ((Math.ceil((12 + 3 * 0.6) / 2) + 1.5) * 1.6))) < 0.1);
  const standby = { id: 3, name: "-Standby-", type: "standby", schedule: [{ gameId: 7, memberName: "Cy <C>" }, { gameId: 7, memberName: "Di" }] };
  const standbyHtml = model.dancecardPrintHtml(standby);
  assert.match(standbyHtml, /Standby Schedule for 2027/);
  assert.match(standbyHtml, /<span class="dc-date">Jan 4<\/span><span class="dc-partner">Cy &lt;C&gt;, Di<\/span>/);
  assert.match(standbyHtml, /<span class="dc-date">Dec 28<\/span><span class="dc-blank">Monday · Pairs<\/span>/);
  delete model.state.calendar.upcomingGames;
  assert.equal(model.dancecardPrintHtml(), "");
});

test("the club logo resets to the plain Calendar and forgets temporary choices", () => {
  const model = browserModel(); model.location.hash = "#about";
  Object.assign(model.state, { view: "open", selected: "2026-12-28", month: "2026-12", actingMemberId: 12, partnerPrefill: 5, openPartnerId: 5, gameTypeFilter: "stac" });
  model.resetToDefault();
  assert.equal(model.state.view, null); assert.equal(model.state.selected, null); assert.equal(model.state.month, null);
  assert.equal(model.state.actingMemberId, null); assert.equal(model.state.partnerPrefill, null); assert.equal(model.state.openPartnerId, null);
  assert.equal(model.state.gameTypeFilter, "all"); assert.equal(model.state.calendar, null);
});

test("the Playing dates heading and its buttons show only in the plain Calendar view", () => {
  const model = browserModel();
  model.state.view = null;
  assert.doesNotMatch(model.calendarShell(), /calendar-heading" hidden/);
  for (const view of ["own", "open", "types", 3]) { model.state.view = view; assert.match(model.calendarShell(), /calendar-heading" hidden/); }
});
