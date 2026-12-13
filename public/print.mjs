// Printable paper schedules: dance card, Standby, Director and Game Types sheets.
// Loaded by app.js only when someone prints. Everything the sheets need from the page arrives in `ctx`, so this file has no page state of its own.
//
// ctx = { member, calendar, gameTypeLabels, esc, dateLabel, eventLine, partnerWildcardType, wildcardScheduleTitle }

// Printable dance card: every upcoming date of a year, one line each, in two columns.
export const DANCECARD = { maxPt: 14, minPt: 9, lineHeight: 1.6, monthGap: 0.6, usablePt: 650 };
// Splits a year's dates over as few pages as keep the font readable, and returns the largest font that fits.
// `textOf` (the printed text lines of one date) is given only for sheets whose lines may wrap: the font and page split then allow for the extra lines.
export function planDancecard(items, textOf = null) {
  let size = DANCECARD.maxPt, plan;
  for (let pass = 0; pass < 4; pass++) {
    // Characters that fit across the name column at this font (about 24 at 13.6 pt on a Letter page).
    const perLine = Math.max(8, Math.floor(24 * 13.6 / size));
    plan = planDancecardLines(items, textOf ? item => textOf(item).reduce((sum, part) => sum + Math.max(1, Math.ceil(part.length / perLine)), 0) : () => 1);
    if (!textOf || Math.abs(plan.size - size) < 0.05) break;
    size = plan.size;
  }
  return plan;
}
function planDancecardLines(items, lineOf) {
  if (!items.length) return { pages: [[]], size: DANCECARD.maxPt };
  const months = [];
  for (const item of items) {
    const key = item.date.slice(0, 7);
    if (!months.length || months[months.length - 1].key !== key) months.push({ key, items: [] });
    months[months.length - 1].items.push(item);
  }
  const rows = list => list.reduce((sum, item) => sum + lineOf(item), 0);
  const units = group => rows(group.items) + DANCECARD.monthGap;
  const total = months.reduce((sum, group) => sum + units(group), 0);
  // A month may run from the first column into the second, so a page is as tall as half its rows (plus the gaps between months).
  const columnHeight = page => {
    let gaps = 0, key = null, lines = 0;
    for (const item of page) { if (item.date.slice(0, 7) !== key) { key = item.date.slice(0, 7); gaps += DANCECARD.monthGap; } lines += lineOf(item); }
    return Math.ceil((lines + gaps) / 2);
  };
  const cutInto = pages => {
    // Cut after whole months, as close to an even share per page as possible.
    const result = [[]]; let carried = 0;
    for (const group of months) {
      const target = total * result.length / pages;
      if (result.length < pages && result[result.length - 1].length && Math.abs(carried - target) < Math.abs(carried + units(group) - target)) result.push([]);
      result[result.length - 1].push(...group.items); carried += units(group);
    }
    const size = Math.min(DANCECARD.maxPt, DANCECARD.usablePt / ((Math.max(...result.map(columnHeight)) + 1.5) * DANCECARD.lineHeight));
    return { pages: result, size: Math.round(size * 10) / 10 };
  };
  let plan = cutInto(1);
  for (let pages = 2; pages <= months.length && plan.size < DANCECARD.minPt; pages++) plan = cutInto(pages);
  return plan;
}
const dancecardPartnerWords = { guest: "Guest", standby: "Standby", unavailable: "Unavailable", director: "Director" };
// Without a wildcard: the signed-in (or selected) member's own card. With one: who is on that wildcard on each date.
export function dancecardPrintHtml(ctx, wildcardCard = null, typeFilter = null) {
  const { member, calendar, gameTypeLabels: GAME_TYPE_LABELS, esc, dateLabel, eventLine, partnerWildcardType, wildcardScheduleTitle } = ctx;
  if (!Array.isArray(calendar?.upcomingGames) || !Array.isArray(calendar?.memberAssignments)) return "";
  const own = new Map(calendar.memberAssignments.filter(row => row.memberId === member.id).map(row => [row.gameId, row]));
  const named = new Map();
  for (const row of wildcardCard?.schedule || []) { if (!named.has(row.gameId)) named.set(row.gameId, []); named.get(row.gameId).push(row.memberName); }
  const heading = wildcardCard ? wildcardScheduleTitle(wildcardCard) : typeFilter ? (typeFilter === "all" ? "All games" : `${GAME_TYPE_LABELS[typeFilter]} games`) : "Dancecard";
  const years = new Map();
  for (const game of calendar.upcomingGames.filter(game => game.date >= calendar.today && (!typeFilter || typeFilter === "all" || (game.acbl_game_type || "club-game") === typeFilter))) {
    const year = game.date.slice(0, 4);
    if (!years.has(year)) years.set(year, []);
    years.get(year).push(game);
  }
  return [...years].map(([year, games]) => {
    // A game with no description shows only its type; no weekday is filled in.
    const lineText = game => [game.gameName, eventLine(game) || "Pairs"].filter(Boolean);
    const { pages, size } = planDancecard(games, typeFilter ? lineText : null);
    return pages.map((page, index) => {
      let month = null;
      const cells = page.map(game => {
        const row = own.get(game.gameId), start = game.date.slice(0, 7) !== month; month = game.date.slice(0, 7);
        const wildcard = row?.partnerId ? partnerWildcardType(row.partnerId) : null;
        const partner = row?.partnerId ? (wildcard ? dancecardPartnerWords[wildcard] : row.partnerName) : "";
        // No partner yet: the game itself, in light grey, to be written over by hand.
        const what = typeFilter ? `<span class="dc-partner">${lineText(game).map(part => `<span class="dc-desc">${esc(part)}</span>`).join("")}</span>`
          : wildcardCard ? (named.has(game.gameId) ? `<span class="dc-partner">${esc(named.get(game.gameId).join(", "))}</span>` : `<span class="dc-blank">${esc([game.gameName || dateLabel(game.date, { weekday: "long" }), eventLine(game) || "Pairs"].join(" · "))}</span>`)
          : wildcard === "unavailable" ? `<span class="dc-struck"></span>`
          : partner ? `<span class="dc-partner">${esc(partner)}</span>`
          : `<span class="dc-blank">${esc([game.gameName || dateLabel(game.date, { weekday: "long" }), eventLine(game) || "Pairs"].join(" · "))}</span>`;
        return { struck: wildcard === "unavailable" && !wildcardCard && !typeFilter, start, html: `<span class="dc-date">${dateLabel(game.date, { month: "short", day: "numeric" })}</span>${what}` };
      });
      // Consecutive Unavailable dates in one month share one wrapper, so a single diagonal runs unbroken across all of them.
      // Runs are capped so the wrapper, which cannot split across columns, stays small enough to balance them.
      // Each month is one block that never splits between columns.
      let rows = "";
      for (let from = 0; from < cells.length;) {
        let to = from + 1; while (to < cells.length && !cells[to].start) to++;
        let inner = "";
        for (let at = from; at < to;) {
          if (!cells[at].struck) { inner += `<li class="dc-row">${cells[at].html}</li>`; at++; continue; }
          let end = at; while (end < to && end - at < 8 && cells[end].struck) end++;
          inner += `<li class="dc-run">${cells.slice(at, end).map(cell => `<div class="dc-row">${cell.html}</div>`).join("")}<svg class="dc-slash" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="100" x2="100" y2="0" vector-effect="non-scaling-stroke"/></svg></li>`;
          at = end;
        }
        rows += `<li class="dc-month"><ul class="dc-month-rows">${inner}</ul></li>`;
        from = to;
      }
      return `<section class="dc-page" data-size="${size}"><h1 class="dc-title"><img class="print-logo" src="./club-logo.png" alt="">${esc(heading)} for ${year}${index ? " (continued)" : ""}</h1><ul class="dc-rows${typeFilter ? " dc-wrap" : ""}">${rows}</ul></section>`;
    }).join("");
  }).join("");
}
// Puts the sheet on the page, prints it and removes it afterwards.
export function printSheet(html, suffix = "") {
  document.querySelector(".dancecard-print")?.remove();
  const sheet = document.createElement("div");
  sheet.className = "dancecard-print"; sheet.innerHTML = html;
  // The page policy blocks inline style attributes, so the fitted font size is applied through the style object.
  for (const page of sheet.querySelectorAll(".dc-page")) page.style.setProperty("--dc-size", `${page.dataset.size}pt`);
  document.body.append(sheet); document.body.classList.add("printing-dancecard");
  // Browsers suggest the page title as the file name when saving as PDF, e.g. "CABC Standby Schedule for 2026".
  const pageTitle = document.title, heading = sheet.querySelector(".dc-title")?.textContent.trim();
  if (heading) document.title = `CABC ${heading}${suffix ? ` - ${suffix}` : ""}`;
  addEventListener("afterprint", () => { document.title = pageTitle; document.body.classList.remove("printing-dancecard"); sheet.remove(); }, { once: true });
  print();
}
