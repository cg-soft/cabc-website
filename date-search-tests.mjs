import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createCalendar } from "./public/calendar.mjs";
import { createPanels } from "./public/panels.mjs";

const source = name => readFileSync(new URL(`./public/${name}`, import.meta.url), "utf8");
const element = (people, tag = "tr") => {
  const classes = new Set();
  return { dataset: { people }, classes, matches: selector => selector === ".day" && tag === "day", tagName: tag,
    classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name) }, querySelector: () => null };
};

test("searching by a player name hides dates without that player", () => {
  const rows = [element("|ann chen|bo lee"), element("|cy wu"), element("|bo lee|di fox")];
  const table = { classList: { toggle() {} }, querySelector: () => null };
  const empty = { hidden: true };
  const state = { dateSearch: "" };
  const root = { querySelectorAll: selector => selector === "[data-people]" ? rows : [table], querySelector: selector => selector === "[data-date-search-empty]" ? empty : null };
  const { applySearch } = createCalendar({ document: { querySelector: () => root }, state });
  const hidden = () => rows.map(row => row.classes.has("search-hide"));
  applySearch();
  assert.deepEqual(hidden(), [false, false, false]);
  state.dateSearch = "Bo";
  applySearch();
  assert.deepEqual(hidden(), [false, true, false]);
  state.dateSearch = "lee ann";
  applySearch();
  assert.deepEqual(hidden(), [false, true, true], "every word must match");
  state.dateSearch = "nobody";
  applySearch();
  assert.equal(empty.hidden, false);
  state.dateSearch = "";
  applySearch();
  assert.equal(empty.hidden, true);
});

test("every list of dates has the search box and names to match", () => {
  const panels = source("panels.mjs");
  assert.equal((panels.match(/searchBox\(\) \+ scheduleTables\(/g) || []).length, 2, "wildcard and own lists; Open Dates and Game Types have dropdowns instead");
  assert.match(panels, /data-date-search/);
  assert.match(panels, /g => String\(g\.partnerName \|\| ""\)\.toLowerCase\(\)/);
  assert.doesNotMatch(source("calendar.mjs"), /searchBox/, "the month calendar has no search box");
  assert.match(source("app.js"), /input\[data-date-search\]/);
});

test("the schedule panels carry the lower-case names of the people on each date", () => {
  const state = { dateSearch: "x", calendar: { members: [{ id: 1, name: "Ann Chen" }, { id: 2, name: "Bo Lee" }],
    upcomingEntries: [{ gameId: 7, memberId: 1 }, { gameId: 7, memberId: 2 }, { gameId: 8, memberId: 2 }], upcomingGames: [{ gameId: 7, date: "2026-11-02", time: "11:30", acbl_game_type: "club-game" }],
    memberAssignments: [], today: "2026-10-24" }, user: { role: "admin" }, pane: {}, gameTypeFilter: "all" };
  const identity = value => value;
  const panels = createPanels({ state: Object.assign(state, { view: 9 }), esc: identity, dateLabel: () => "", timeLabel: () => "", button: () => "", schedulingMember: () => ({ id: 1, name: "Ann Chen" }),
    wildcardById: () => ({ id: 9, type: "guest", name: "Guest", schedule: [{ gameId: 7, date: "2026-11-02", time: "11:30", memberName: "Ann Chen" }] }), partnerWildcardType: () => null, wildcardStatus: {}, eventLine: () => "", typeName: () => "", wildcardScheduleTitle: () => "", GAME_TYPE_LABELS: { "club-game": "Club game" } });
  const html = panels.wildcardPanel();
  assert.match(html, /data-people="\|ann chen\|bo lee"/);
  assert.match(html, /value="x"/);
});
