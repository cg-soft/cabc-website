// The schedule panels: the left-hand lists of Open Dates, My Own Dates, Game Types, Standby and Director.
// app.js loads this file with the calendar and passes in what the panels read from the page.
export function createPanels(host) {
  const { state, esc, dateLabel, timeLabel, button, schedulingMember, wildcardById, partnerWildcardType, wildcardStatus, eventLine, typeName, wildcardScheduleTitle, GAME_TYPE_LABELS } = host;
  // Search by player name: the box sits at the top of each list and calendar.mjs hides the dates that do not match.
  // Each row carries the lower-case names of the people on that date in data-people.
  const searchBox = () => `<div class="date-search"><label class="roster-search"><span class="visually-hidden">Search by player name</span><input type="search" data-date-search placeholder="Search by player name" autocomplete="off" maxlength="80" value="${esc(state.dateSearch || "")}"></label><p class="empty-copy" data-date-search-empty hidden>No dates match that name.</p></div>`;
  // Everyone registered on each upcoming game, from the full list the server sends; null when an older server cannot say.
  function playersByGame() {
    if (!Array.isArray(state.calendar.upcomingEntries)) return null;
    const names = new Map(state.calendar.members.map(m => [m.id, m.name])), result = new Map();
    for (const row of state.calendar.upcomingEntries) result.set(row.gameId, `${result.get(row.gameId) || ""}|${names.get(row.memberId) || ""}`);
    return result;
  }
  const people = players => g => String(players?.get(g.gameId) ?? "").toLowerCase();
  function scheduleTables(items, action, title, details, selectedDate = null, who = null) {
    const chosen = selectedDate instanceof Set ? selectedDate : new Set(selectedDate ? [selectedDate] : []);
    const years = new Map();
    for (const item of [...items].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))) {
      const year = item.date.slice(0, 4);
      if (!years.has(year)) years.set(year, []);
      years.get(year).push(item);
    }
    return [...years].map(([year, rows]) => `<table class="wildcard-schedule" aria-label="${esc(title)}, ${esc(year)}">
      <caption><h3>${esc(year)}</h3></caption><colgroup><col class="schedule-date-column"><col></colgroup>
      <thead class="schedule-column-headings"><tr><th scope="col">Date and time</th><th scope="col">Game and details</th></tr></thead>
      <tbody>${rows.map(g => `<tr data-action="${action}" data-jump="${g.date}"${who ? ` data-people="${esc(who(g))}"` : ""}${chosen.has(g.date) ? ' class="selected" aria-selected="true"' : ""}>
        <td><button type="button" class="schedule-date-button" aria-label="${esc(g.gameName || "Playing date")}, ${esc(dateLabel(g.date, { weekday: "long", month: "long", day: "numeric", year: "numeric" }))}, ${timeLabel(g.time)}"><span class="jump-date"><strong>${dateLabel(g.date, { month: "short", day: "numeric" })}</strong><span>${timeLabel(g.time)}</span></span></button></td>
        <td><div class="jump-copy"><strong>${esc(g.gameName || dateLabel(g.date, { weekday: "long" }))}</strong>${details(g)}</div></td>
      </tr>`).join("")}</tbody></table>`).join("");
  }
  const isDuty = wildcard => ["standby", "director"].includes(wildcard?.type);
  const dutyName = wildcard => wildcard.type === "director" ? "director" : "standby";
  function wildcardPanel() {
    const wildcard = wildcardById(state.view);
    if (!wildcard) { state.view = null; return null; }
    const grouped = new Map();
    for (const row of wildcard.schedule) {
      if (!grouped.has(row.gameId))
        grouped.set(row.gameId, { gameId: row.gameId, date: row.date, time: row.time, gameName: row.gameName, eventType: row.eventType, members: [] });
      grouped.get(row.gameId).members.push(row.memberName);
    }
    // Standby and Director need someone on every date, so their lists show every upcoming date, with or without a name yet.
    const duty = isDuty(wildcard) && Array.isArray(state.calendar.upcomingGames);
    const items = duty ? state.calendar.upcomingGames.filter(game => game.date >= state.calendar.today).map(game => grouped.get(game.gameId) || { ...game, members: [] })
      : [...grouped.values()];
    const title = wildcardScheduleTitle(wildcard);
    // Only Standby and Director are one per game; Guest and Unavailable can repeat, so they have no sheet.
    const paned = ["standby", "director"].includes(wildcard.type);
    const printable = ["standby", "director"].includes(wildcard.type) && Array.isArray(state.calendar.upcomingGames) && Array.isArray(state.calendar.memberAssignments);
    return `<div class="dance-date-header"><div><h2>${esc(title)}</h2><p class="muted">Pacific time</p></div>${printable ? button("Print", "print-dancecard", "quiet compact") : ""}</div>
      ${items.length ? searchBox() + scheduleTables(items, paned ? "duty-select" : "wildcard-jump", title, g => `${eventLine(g) ? `<span>${esc(eventLine(g))}</span>` : ""}<span class="jump-members${g.members.length ? "" : " unassigned"}">${g.members.length ? g.members.map(esc).join(", ") : `No ${dutyName(wildcard)} yet`}</span>`, paned ? new Set(state.pane.dates || []) : null, people(playersByGame())) : '<p class="empty-copy">No upcoming assignments.</p>'}
      <p class="small-note">${paned ? (wildcard.type === "director" ? (state.user.role === "admin" ? "Select a date to assign its director. Select several dates to assign them together." : "Select a date to see its director. Only administrators assign directors.") : "Select a date to sign up for standby. Select several dates to sign up for all of them.") : "Read-only view. Choose Calendar in the View menu to register or change a date."}</p>`;
  }
  // The right-hand pane of the Standby and Director views: who has the duty on the chosen date, and how to sign up or assign someone.
  function dutyCard() {
    const wildcard = wildcardById(state.view), game = state.calendar.games.find(g => g.date === state.pane.date);
    if (!isDuty(wildcard) || !game) return `<p class="muted">Select a date to ${wildcard?.type === "director" ? "see its director" : "sign up for standby"}.</p>`;
    const admin = state.user.role === "admin", name = dutyName(wildcard), label = name[0].toUpperCase() + name.slice(1);
    const entries = state.calendar.entries.filter(e => e.game_id === game.id), closed = game.date < state.calendar.today;
    const holders = entries.filter(e => e.partner_id === wildcard.id);
    const member = schedulingMember(), acting = member.id !== state.user.id;
    const busy = id => entries.some(e => e.member_id === id && e.partner_id);
    const attrs = id => `data-game="${game.id}" data-member="${id}" data-duty="${wildcard.id}"`;
    const list = holders.length ? `<ul class="duty-list">${holders.map(e => `<li><span>${esc(e.name)}${e.member_id === state.user.id ? " (you)" : ""}</span>${!closed && (admin || e.member_id === state.user.id) ? `<button type="button" class="text-button danger" data-action="duty-remove" ${attrs(e.member_id)} aria-label="Remove ${esc(e.name)} as ${name}">Remove</button>` : ""}</li>`).join("")}</ul>`
      : `<p class="empty-copy">No ${name} yet.</p>`;
    let controls = "";
    if (closed) controls = '<p class="closed-note">This date has passed.</p>';
    else {
      const own = holders.some(e => e.member_id === member.id);
      if (wildcard.type === "standby" && !own) controls += busy(member.id)
        ? `<p class="small-note">${acting ? esc(member.name) + " is" : "You are"} already registered for this date with a partner. Cancel that registration on the Calendar first, then sign up for standby.</p>`
        : `<button type="button" class="primary wide" data-action="duty-add" ${attrs(member.id)}>${acting ? `Put ${esc(member.name)} on standby` : "Put me on standby"}</button>`;
      if (admin) {
        const options = state.calendar.members.filter(m => m.active !== 0 && !m.guest && !wildcardById(m.id) && !busy(m.id));
        controls += `<form class="duty-assign" data-duty-form data-game="${game.id}" data-duty="${wildcard.id}"><label>Assign ${name === "director" ? "a director" : "someone to standby"}<select name="memberId" aria-label="Person to assign as ${name}"><option value="">Choose a member</option>${options.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join("")}</select></label><button type="button" class="quiet wide" data-action="duty-assign" data-game="${game.id}" data-duty="${wildcard.id}">Assign ${name}</button></form>`;
      } else if (wildcard.type === "director") controls += '<p class="small-note">Only administrators assign directors.</p>';
    }
    return `<div class="dance-date-header"><div class="selected-date-number" aria-hidden="true"><span>${dateLabel(game.date, { month: "short" })}</span><strong>${Number(game.date.slice(-2))}</strong></div><div><p class="eyebrow">${label}</p><h2>${esc(game.name || dateLabel(game.date, { weekday: "long", month: "long", day: "numeric" }))}</h2><p class="muted">${timeLabel(game.time)} · Pacific time</p></div></div>
      <div class="pair-heading"><h3>${label}</h3><span>${holders.length}</span></div>${list}<div class="duty-controls">${controls}</div>`;
  }
  // The right-hand pane of the Standby and Director views when several dates are selected.
  function batchCard() {
    const wildcard = wildcardById(state.view), name = dutyName(wildcard), director = name === "director";
    const admin = state.user.role === "admin", member = schedulingMember();
    const dates = [...(state.pane.dates || [])].sort();
    const options = state.calendar.members.filter(m => m.active !== 0 && !m.guest && !wildcardById(m.id));
    const picker = admin ? `<label>For<select name="memberId" aria-label="Person"><option value="${member.id}">${esc(member.name)}${member.id === state.user.id ? " (you)" : ""}</option>${options.filter(m => m.id !== member.id).map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join("")}</select></label>` : "";
    const replace = director ? '<label class="remember-device"><input type="checkbox" name="replace"><span>Replace a director already assigned</span></label>' : "";
    const add = director ? "Assign as director" : admin ? "Sign up for standby" : "Sign me up for standby";
    const remove = director ? "Remove the director from these dates" : admin ? "Take off standby" : "Take me off standby";
    return `<div class="dance-date-header"><div><p class="eyebrow">${director ? "Director" : "Standby"}</p><h2>${dates.length} dates selected</h2><p class="muted">Pacific time</p></div></div>
      <ul class="batch-dates">${dates.map(d => `<li>${esc(dateLabel(d, { weekday: "short", month: "short", day: "numeric" }))}</li>`).join("")}</ul>
      <form class="duty-assign" data-batch>${picker}${replace}
        <button type="button" class="primary wide" data-action="duty-batch-add">${add}</button>
        <button type="button" class="quiet wide" data-action="duty-batch-remove">${remove}</button>
        <button type="button" class="text-button" data-action="duty-clear">Clear selection</button></form>
      <p class="small-note">Past dates and dates that already have a partner are skipped and listed afterwards.</p>`;
  }
  // What happened after a batch change: how many dates changed and why any were skipped.
  function batchResult() {
    const result = state.pane.result;
    const skipped = result.skipped.map(row => `<li><strong>${esc(dateLabel(row.date, { weekday: "short", month: "short", day: "numeric" }))}</strong> ${esc(row.reason)}</li>`).join("");
    return `<div class="dance-date-header"><div><p class="eyebrow">${esc(result.title)}</p><h2>${result.done} ${result.done === 1 ? "date" : "dates"} changed</h2></div></div>
      ${skipped ? `<h3>Skipped</h3><ul class="batch-skipped">${skipped}</ul>` : '<p class="muted">Nothing was skipped.</p>'}
      <button type="button" class="quiet wide" data-action="duty-clear">Done</button>`;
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
      const options = state.calendar.members.filter(m => m.active !== 0 && !m.guest && m.id !== member.id && !wildcardById(m.id))
        .map(m => ({ member: m, count: shared(m).length })).filter(o => o.count > 0)
        .sort((a, b) => b.count - a.count || a.member.name.localeCompare(b.member.name));
      if (!options.some(o => o.member.id === state.openPartnerId)) state.openPartnerId = null;
      picker = `<label class="acting-identity"><span>Possible partner</span><select data-open-partner aria-label="Possible partner"><option value="">Anyone</option>${options.map(o => `<option value="${o.member.id}"${o.member.id === state.openPartnerId ? " selected" : ""}>${esc(o.member.name)} (${o.count} ${o.count === 1 ? "date" : "dates"} in common)</option>`).join("")}</select></label>`;
      const partner = options.find(o => o.member.id === state.openPartnerId);
      if (partner) { items = shared(partner.member); note = `Showing dates when both ${esc(member.name)} and ${esc(partner.member.name)} have no entry yet. ${note}`; }
    }
    return `${heading}${picker}${items.length ? scheduleTables(items, "pane-select", "Dates to register", g => `<span>${esc([eventLine(g) || "Pairs", g.guestsAllowed === false ? "No guests" : ""].filter(Boolean).join(" · "))}</span><span class="jump-members">Not registered yet</span>`, state.pane.date) : '<p class="empty-copy">You are registered for every upcoming date.</p>'}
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
    const detail = g => `<span>${esc([g.eventType === "teams" ? "Team event" : "Pairs", GAME_TYPE_LABELS[g.acbl_game_type || "club-game"] || "", g.online ? "Online" : "", g.guestsAllowed === false ? "No guests" : "Guests allowed"].filter(Boolean).join(" · "))}</span>`;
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
    return `${heading}${items.length ? searchBox() + scheduleTables(items, "pane-select", "Your schedule", g => `<span>${g.eventType === "teams" ? `${esc(eventLine(g))} · ${g.teamId ? "Team formed" : "Not yet in a team"}` : esc([typeName(g) || "Pairs", g.online ? "Online" : ""].filter(Boolean).join(" · "))}</span><span class="jump-members">${esc(status(g))}</span>`, state.pane.date, g => String(g.partnerName || "").toLowerCase()) : '<p class="empty-copy">No assignments for today or later.</p>'}
      <p class="small-note">Select a date to see its dance card and register or change it.</p>`;
  }
  return { searchBox, scheduleTables, wildcardPanel, dutyCard, batchCard, batchResult, openDatesPanel, gameTypesPanel, ownDatesPanel };
}
