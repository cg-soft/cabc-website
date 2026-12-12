// The schedule panels: the left-hand lists of Open Dates, My Own Dates, Game Types, Standby and Director.
// app.js loads this file with the calendar and passes in what the panels read from the page.
export function createPanels(host) {
  const { state, esc, dateLabel, timeLabel, button, schedulingMember, wildcardById, partnerWildcardType, wildcardStatus, eventLine, typeName, wildcardScheduleTitle, GAME_TYPE_LABELS } = host;
  function scheduleTables(items, action, title, details, selectedDate = null) {
    const years = new Map();
    for (const item of [...items].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))) {
      const year = item.date.slice(0, 4);
      if (!years.has(year)) years.set(year, []);
      years.get(year).push(item);
    }
    return [...years].map(([year, rows]) => `<table class="wildcard-schedule" aria-label="${esc(title)}, ${esc(year)}">
      <caption><h3>${esc(year)}</h3></caption><colgroup><col class="schedule-date-column"><col></colgroup>
      <thead class="schedule-column-headings"><tr><th scope="col">Date and time</th><th scope="col">Game and details</th></tr></thead>
      <tbody>${rows.map(g => `<tr data-action="${action}" data-jump="${g.date}"${g.date === selectedDate ? ' class="selected" aria-selected="true"' : ""}>
        <td><button type="button" class="schedule-date-button" aria-label="${esc(g.gameName || "Playing date")}, ${esc(dateLabel(g.date, { weekday: "long", month: "long", day: "numeric", year: "numeric" }))}, ${timeLabel(g.time)}"><span class="jump-date"><strong>${dateLabel(g.date, { month: "short", day: "numeric" })}</strong><span>${timeLabel(g.time)}</span></span></button></td>
        <td><div class="jump-copy"><strong>${esc(g.gameName || dateLabel(g.date, { weekday: "long" }))}</strong>${details(g)}</div></td>
      </tr>`).join("")}</tbody></table>`).join("");
  }
  function wildcardPanel() {
    const wildcard = wildcardById(state.view);
    if (!wildcard) { state.view = null; return null; }
    const grouped = new Map();
    for (const row of wildcard.schedule) {
      if (!grouped.has(row.gameId))
        grouped.set(row.gameId, { gameId: row.gameId, date: row.date, time: row.time, gameName: row.gameName, eventType: row.eventType, members: [] });
      grouped.get(row.gameId).members.push(row.memberName);
    }
    const items = [...grouped.values()];
    const title = wildcardScheduleTitle(wildcard);
    // Only Standby and Director are one per game; Guest and Unavailable can repeat, so they have no sheet.
    const paned = ["standby", "director"].includes(wildcard.type);
    const printable = ["standby", "director"].includes(wildcard.type) && Array.isArray(state.calendar.upcomingGames) && Array.isArray(state.calendar.memberAssignments);
    return `<div class="dance-date-header"><div><h2>${esc(title)}</h2><p class="muted">Pacific time</p></div>${printable ? button("Print", "print-dancecard", "quiet compact") : ""}</div>
      ${items.length ? scheduleTables(items, paned ? "pane-select" : "wildcard-jump", title, g => `${eventLine(g) ? `<span>${esc(eventLine(g))}</span>` : ""}<span class="jump-members">${g.members.map(esc).join(", ")}</span>`, paned ? state.pane.date : null) : '<p class="empty-copy">No upcoming assignments.</p>'}
      <p class="small-note">${paned ? "Select a date to see its dance card and register." : "Read-only view. Choose Calendar in the View menu to register or change a date."}</p>`;
  }
  function openDatesPanel() {
    const member = schedulingMember();
    const heading = `<div class="dance-date-header"><div><h2>Dates to register</h2><p class="muted">${esc(member.name)} · Today and upcoming · Pacific time</p></div></div>`;
    // Older servers do not send the full list of upcoming games; never show a partial list as complete.
    if (!Array.isArray(state.calendar.upcomingGames) || !Array.isArray(state.calendar.memberAssignments))
      return `${heading}<p class="empty-copy" role="status">The list of open dates is unavailable until the updated server is running. Ask the administrator to finish the server upgrade and restart.</p>`;
    const taken = new Set(state.calendar.memberAssignments.filter(row => row.memberId === member.id).map(row => row.gameId));
    let items = state.calendar.upcomingGames.filter(game => game.date >= state.calendar.today && !taken.has(game.gameId));
    // Possible partners: active members who are also free on some of these dates.
    let picker = "", note = "Select a date to register. Dates you marked Unavailable or Standby count as registered.";
    if (Array.isArray(state.calendar.upcomingEntries)) {
      const busy = new Map();
      for (const row of state.calendar.upcomingEntries) { if (!busy.has(row.memberId)) busy.set(row.memberId, new Set()); busy.get(row.memberId).add(row.gameId); }
      const shared = other => items.filter(game => !busy.get(other.id)?.has(game.gameId));
      const options = state.calendar.members.filter(m => m.active !== 0 && m.id !== member.id && !wildcardById(m.id))
        .map(m => ({ member: m, count: shared(m).length })).filter(o => o.count > 0)
        .sort((a, b) => b.count - a.count || a.member.name.localeCompare(b.member.name));
      if (!options.some(o => o.member.id === state.openPartnerId)) state.openPartnerId = null;
      picker = `<label class="acting-identity"><span>Possible partner</span><select data-open-partner aria-label="Possible partner"><option value="">Anyone</option>${options.map(o => `<option value="${o.member.id}"${o.member.id === state.openPartnerId ? " selected" : ""}>${esc(o.member.name)} (${o.count} ${o.count === 1 ? "date" : "dates"} in common)</option>`).join("")}</select></label>`;
      const partner = options.find(o => o.member.id === state.openPartnerId);
      if (partner) { items = shared(partner.member); note = `Showing dates when both ${esc(member.name)} and ${esc(partner.member.name)} have no entry yet. ${note}`; }
    }
    return `${heading}${picker}${items.length ? scheduleTables(items, "pane-select", "Dates to register", g => `<span>${esc(eventLine(g) || "Pairs")}</span><span class="jump-members">Not registered yet</span>`, state.pane.date) : '<p class="empty-copy">You are registered for every upcoming date.</p>'}
      <p class="small-note">${note}</p>`;
  }
  // Administrators only: upcoming games grouped under one chosen ACBL game type (or all types).
  function gameTypesPanel() {
    const filter = Object.hasOwn(GAME_TYPE_LABELS, state.gameTypeFilter) ? state.gameTypeFilter : "all";
    const picker = `<label class="acting-identity"><span>ACBL game type</span><select data-game-type-filter aria-label="ACBL game type"><option value="all"${filter === "all" ? " selected" : ""}>All types</option>${Object.entries(GAME_TYPE_LABELS).map(([value, text]) => `<option value="${value}"${value === filter ? " selected" : ""}>${esc(text)}</option>`).join("")}</select></label>`;
    const heading = `<div class="dance-date-header"><div><h2>Games by ACBL type</h2><p class="muted">Today and upcoming · Pacific time</p></div>${Array.isArray(state.calendar.upcomingGames) && Array.isArray(state.calendar.memberAssignments) ? button("Print", "print-dancecard", "quiet compact") : ""}</div>${picker}`;
    if (!Array.isArray(state.calendar.upcomingGames))
      return `${heading}<p class="empty-copy" role="status">The list of games is unavailable until the updated server is running. Ask the administrator to finish the server upgrade and restart.</p>`;
    const items = state.calendar.upcomingGames.filter(game => game.date >= state.calendar.today && (filter === "all" || (game.acbl_game_type || "club-game") === filter));
    const detail = g => `<span>${esc([g.eventType === "teams" ? "Team event" : "Pairs", GAME_TYPE_LABELS[g.acbl_game_type || "club-game"] || ""].filter(Boolean).join(" · "))}</span>`;
    return `${heading}${items.length ? scheduleTables(items, "pane-select", "Games by ACBL type", detail, state.pane.date) : '<p class="empty-copy">No upcoming games of this type.</p>'}
      <p class="small-note">Select a date to edit its game, including its ACBL game type.</p>`;
  }
  function ownDatesPanel() {
    const member = schedulingMember();
    const printable = Array.isArray(state.calendar.upcomingGames) && Array.isArray(state.calendar.memberAssignments);
    const heading = `<div class="dance-date-header"><div><h2>Your schedule</h2><p class="muted">${esc(member.name)} · Today and upcoming · Pacific time</p></div>${printable ? button("Print", "print-dancecard", "quiet compact") : ""}</div>`;
    // Never mistake an older backend's month-only data for a complete schedule.
    if (!Array.isArray(state.calendar.memberAssignments))
      return `${heading}<p class="empty-copy" role="status">The complete schedule is unavailable until the updated server is running. Ask the administrator to finish the server upgrade and restart.</p>`;
    const items = state.calendar.memberAssignments.filter(row =>
      row.memberId === member.id && row.date >= state.calendar.today);
    const status = row => {
      const type = partnerWildcardType(row.partnerId);
      return type ? wildcardStatus[type]
        : row.partnerName ? `With ${row.partnerName}` : "Registered · partner needed";
    };
    return `${heading}${items.length ? scheduleTables(items, "pane-select", "Your schedule", g => `<span>${g.eventType === "teams" ? `${esc(eventLine(g))} · ${g.teamId ? "Team formed" : "Not yet in a team"}` : esc(typeName(g) || "Pairs")}</span><span class="jump-members">${esc(status(g))}</span>`, state.pane.date) : '<p class="empty-copy">No assignments for today or later.</p>'}
      <p class="small-note">Select a date to see its dance card and register or change it.</p>`;
  }
  return { scheduleTables, wildcardPanel, openDatesPanel, gameTypesPanel, ownDatesPanel };
}
