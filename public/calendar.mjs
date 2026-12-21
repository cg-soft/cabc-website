// The calendar screen: the page shell, the month grid with its agenda, the two-pane schedule views and the dance card.
// app.js loads this file with the schedule panels and passes in what the screen reads from the page.
export function createCalendar(host) {
  const { document, state, app, esc, dateLabel, timeLabel, button, header, viewControl, installHelp, drawActingControls, drawViewBar, schedulingMember, actingForMember, wildcardById, wildcardList, partnerWildcardType, wildcardStatus, pairRowsFor, typeName, typeTag, panels, cardLink } = host;
  function shell() {
    return header(`<span class="identity">${esc(state.user.name)}</span>${viewControl()}${button("Log out", "logout", "quiet")}`, false, "calendar-header") +
      `<main class="calendar-page"><div class="calendar-heading"${state.view !== null ? " hidden" : ""}><div><p class="eyebrow">Club calendar</p><h1>Playing dates</h1></div>
      <div class="admin-actions">${button("Help", "help", "quiet")}${button("Export my games", "export-games", "quiet")}${state.user.role === "admin" ? button("+ Add date", "add-date", "primary") : ""}</div></div>
      ${state.config?.preview ? '<p class="preview-line">Private preview · fictional members and sample dates</p>' : ""}
      ${state.user.role === "admin" ? '<div id="acting-controls"></div><div id="acting-status"></div>' : ""}
      <div id="calendar-content" aria-busy="true"><div class="loading-surface">Loading the calendar…</div></div>${installHelp()}</main>`;
  }
  function gameCount(game, pairs) {
    if (game.event_type !== "teams") return `${pairs} ${pairs === 1 ? "pair" : "pairs"}`;
    const count = (state.calendar.teams || []).filter(team => team.game_id === game.id).length;
    return `${count} ${count === 1 ? "team" : "teams"}`;
  }
  function draw() {
    const { games, entries, today } = state.calendar;
    if (state.view === "types" && state.user.role !== "admin") state.view = null;
    if (state.view && typeof state.view !== "string" && !wildcardById(state.view)) state.view = null;
    // The page heading and its Help, Export and Add date buttons belong to the plain Calendar view only.
    const heading = document.querySelector(".calendar-heading");
    if (heading) heading.hidden = state.view !== null;
    drawActingControls(); drawViewBar();
    if (state.view) {
      if (paneView()) { drawTwoPane(); return; }
      document.querySelector("#calendar-content").innerHTML = `<section class="dance-card schedule-pane" aria-label="Schedule" tabindex="-1">${danceCard()}</section>`;
      return;
    }
    if (!state.calendar.months.length) {
      document.querySelector("#calendar-content").innerHTML = `<section class="no-games"><p class="eyebrow">Club calendar</p><h2>No upcoming games</h2><p>There are no games scheduled for today or later.</p><p class="muted">${state.user.role === "admin" ? "Use Add date to schedule the next game." : "Please check back when the club adds more playing dates."}</p></section>`;
      return;
    }
    const [year, month] = state.month.split("-").map(Number);
    const start = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const cells = [];
    for (let i = 0; i < Math.ceil((start + days) / 7) * 7; i++) {
      const day = i - start + 1;
      if (day < 1 || day > days) { cells.push('<div class="day empty" aria-hidden="true"></div>'); continue; }
      const date = `${state.month}-${String(day).padStart(2, "0")}`;
      const game = games.find(g => g.date === date);
      const own = game && entries.find(e => e.game_id === game.id && e.member_id === schedulingMember().id);
      const count = game ? pairRowsFor(entries.filter(e => e.game_id === game.id)).length : 0;
      const label = `<span class="day-number ${date === today ? "today-number" : ""}">${day}</span>`;
      cells.push(game ? `<button class="day playing ${state.selected === date ? "selected" : ""} ${date < today ? "past" : ""}" data-date="${date}" aria-pressed="${state.selected === date}" aria-label="${game.name ? `${esc(game.name)}, ` : ""}${game.event_type === "teams" ? "Team event, " : ""}${esc(dateLabel(date, { weekday: "long", month: "long", day: "numeric" }))}, ${timeLabel(game.time)}, ${gameCount(game, count)}${own ? ", registered" : ""}">
        <span class="day-top">${label}${own ? '<span class="registration-mark" aria-label="Registered">✓</span>' : ""}</span>${game.name ? `<span class="game-name">${esc(game.name)}</span>` : ""}${typeTag(game)}<span class="game-time">${timeLabel(game.time)}</span><span class="game-meta">${gameCount(game, count)}</span></button>` :
        `<div class="day">${label}</div>`);
    }
    const agenda = games.map(game => {
      const own = entries.find(e => e.game_id === game.id && e.member_id === schedulingMember().id);
      const count = pairRowsFor(entries.filter(e => e.game_id === game.id)).length;
      const partner = state.calendar.members.find(m => m.id === own?.partner_id);
      const ownType = own ? partnerWildcardType(own.partner_id) : null;
      const status = own ? (ownType ? wildcardStatus[ownType] : partner ? `With ${partner.name}` : "Registered · partner needed") :
        game.date < today ? "Registration closed" : "Choose your partner";
      return `<button class="agenda-date ${game.date === state.selected ? "selected" : ""} ${game.date < today ? "past" : ""}" data-date="${game.date}" aria-pressed="${game.date === state.selected}" aria-label="${game.name ? `${esc(game.name)}, ` : ""}${game.event_type === "teams" ? "Team event, " : ""}${esc(dateLabel(game.date, {weekday:"long",month:"long",day:"numeric"}))}, ${timeLabel(game.time)}, ${gameCount(game, count)}, ${esc(status)}">
        <span class="agenda-number"><span>${dateLabel(game.date,{month:"short"})}</span><strong>${Number(game.date.slice(-2))}</strong></span>
        <span class="agenda-copy"><strong>${esc(game.name || dateLabel(game.date,{weekday:"long"}))}</strong>${typeTag(game)}<span>${game.name ? `${dateLabel(game.date,{weekday:"short"})} · ` : ""}${timeLabel(game.time)} <span aria-hidden="true">·</span> ${gameCount(game, count)}</span><span class="agenda-status">${esc(status)}</span></span>
        <span class="agenda-indicator" aria-hidden="true">${own ? "✓" : "›"}</span></button>`;
    }).join("");
    document.querySelector("#calendar-content").innerHTML = `<div class="calendar-layout"><section class="calendar" aria-label="Playing dates calendar">
      <div class="month-nav"><div class="month-title"><h2>${dateLabel(`${state.month}-01`, { month: "long", year: "numeric" })}</h2><p>${games.length} playing ${games.length === 1 ? "date" : "dates"} · Pacific time</p></div><div class="month-controls">${button("‹", "previous", "icon-button")}${button("Upcoming", "today", "quiet compact")}${button("›", "next", "icon-button")}</div></div>
      <div class="weekdays" aria-hidden="true">${["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(d => `<span>${d}</span>`).join("")}</div>
      <div class="calendar-grid">${cells.join("")}</div>
      <div class="playing-agenda">${agenda}</div>
      <p class="calendar-note"><span class="legend-square"></span>Playing date <span class="legend-check">✓</span>${actingForMember() ? `${esc(schedulingMember().name)}’s registration` : "Your registration"}</p>
      </section><aside class="dance-card" aria-label="Dance card" tabindex="-1">${danceCard()}</aside></div>`;
    app.querySelector('[data-action="previous"]').setAttribute("aria-label", "Previous month");
    app.querySelector('[data-action="next"]').setAttribute("aria-label", "Next month");
    app.querySelector('[data-action="previous"]').disabled = state.calendar.months.indexOf(state.month) <= 0;
    app.querySelector('[data-action="next"]').disabled = state.calendar.months.indexOf(state.month) === state.calendar.months.length - 1;
  }
  // Two-pane views: dates listed on the left; the chosen date's dance card (or, for Game Types, its edit form) on the right.
  // On phones the right pane becomes a panel under the list.
  const PANE_VIEWS = {
    open: { label: "Dates to register", list: () => panels.openDatesPanel() },
    own: { label: "Schedule", list: () => panels.ownDatesPanel() },
    types: { label: "Games by ACBL type", list: () => panels.gameTypesPanel(), edit: true },
    schedule: { label: "Schedule", list: () => panels.wildcardPanel(), duty: true }   // Standby and Director
  };
  const paneView = () => PANE_VIEWS[state.view] || (["standby", "director"].includes(wildcardById(state.view)?.type) ? PANE_VIEWS.schedule : null);
  function drawTwoPane() {
    const config = paneView(), pane = state.pane;
    const game = pane.date && state.calendar.games.find(g => g.date === pane.date);
    if (!game || (pane.edit && pane.edit.date !== pane.date)) pane.edit = null;
    if (!game) pane.date = null; else state.selected = game.date;
    // Standby and Director: several selected dates share one card, and the outcome of the last batch change stays until dismissed.
    const many = !!config.duty && (pane.dates || []).length > 1, result = !!config.duty && !game && !many && pane.result;
    const detail = many ? panels.batchCard() : result ? panels.batchResult()
      : !game ? '<p class="muted">Select a date to see its dance card and register.</p>'
      : config.duty ? panels.dutyCard()
      : !config.edit ? gameCard()
      : pane.edit?.date === game.date ? pane.edit.html : '<p class="muted" role="status">Loading the game…</p>';
    const bar = many ? `<div class="batch-bar" role="status"><span>${pane.dates.length} dates selected</span>${button("Review", "batch-review", "primary compact")}${button("Clear", "duty-clear", "quiet compact")}</div>` : "";
    document.querySelector("#calendar-content").innerHTML = `<div class="calendar-layout open-layout${game || many || result ? " has-detail" : ""}"><section class="dance-card schedule-pane open-list" aria-label="${config.label}" tabindex="-1">${config.list()}</section><aside class="dance-card open-detail" aria-label="Dance card" tabindex="-1">${detail}</aside></div>${bar}`;
  }
  function danceCard() {
    if (state.view === "own") return panels.ownDatesPanel();
    if (state.view === "open") return panels.openDatesPanel();
    if (state.view === "types") return panels.gameTypesPanel();
    if (state.view) {
      const panel = panels.wildcardPanel();
      if (panel) return panel;
    }
    return gameCard();
  }
  // The dance card of the selected date: its game, registration controls and registered pairs.
  function gameCard() {
    const { games, entries, members, today } = state.calendar;
    const game = games.find(g => g.date === state.selected);
    if (!game) return '<p class="muted">Select a playing date to see its dance card.</p>';
    const list = entries.filter(e => e.game_id === game.id);
    const own = list.find(e => e.member_id === schedulingMember().id);
    const pairs = pairRowsFor(list);
    const singles = list.filter(e => !e.partner_id && !wildcardById(e.member_id));
    const unavailableMembers = list.filter(e => partnerWildcardType(e.partner_id) === "unavailable");
    const standbyMembers = list.filter(e => partnerWildcardType(e.partner_id) === "standby");
    const directors = list.filter(e => partnerWildcardType(e.partner_id) === "director");
    const name = id => members.find(m => m.id === id)?.name || "Person";
    const acting = actingForMember();
    const available = members.filter(m => m.active !== 0 && !m.guest && m.id !== schedulingMember().id &&
      (state.user.role === "admin" || partnerWildcardType(m.id) !== "director") &&
      (game.guests_allowed !== false || acting || partnerWildcardType(m.id) !== "guest") &&
      (wildcardById(m.id) || !list.find(e => e.member_id === m.id)?.partner_id));
    const closed = game.date < today;
    const subject = esc(schedulingMember().name);
    const cancelLabel = acting ? `Cancel registration for ${subject}` : "Cancel my registration";
    let registration = "";
    if (closed) registration = '<p class="closed-note">Registration for this date is closed.</p>';
    else if (own?.partner_id) {
      const type = partnerWildcardType(own.partner_id);
      const cancel = button(cancelLabel, "cancel", "text-button danger");
      registration = type === "guest"
        ? `<div class="your-registration"><p class="eyebrow">${acting ? `${subject}’s partnership` : "Your partnership"}</p><strong>${esc(name(own.partner_id))}</strong><p>${acting ? subject + " is" : "You’re"} playing with a guest.</p>${cancel}</div>`
        : type
          ? `<div class="your-registration"><p class="eyebrow">${acting ? `${subject}’s status` : "Your status"}</p><strong>${esc(name(own.partner_id))}</strong><p>${acting ? subject + " is" : "You’re"} ${type === "director" ? "directing this game." : type === "standby" ? "on standby for this game and can substitute at the last moment." : "marked unavailable for this game and cannot be chosen as a partner."}</p>${cancel}</div>`
          : `<div class="your-registration"><p class="eyebrow">${acting ? `${subject}’s partnership` : "Your partnership"}</p><strong>${esc(name(own.partner_id))}</strong><p>Both players are registered.${cardLink(own.member_id, own.partner_id)}</p>${cancel}</div>`;
    } else registration = `<form id="register-form" data-game="${game.id}"><label>${acting ? `${subject}: ${own ? "add a partner" : "join this game"}` : own ? "You’re registered. Add a partner?" : "Join this game"}<select name="partner" aria-label="Choose a partner">
      <option value="">${own ? "Choose an available member" : acting ? "Looking for a partner" : "I’m looking for a partner"}</option>${available.map(m => `<option value="${m.id}"${state.partnerPrefill?.date === game.date && state.partnerPrefill.memberId === m.id ? " selected" : ""}>${esc(m.name)}</option>`).join("")}
      </select></label><p class="small-note">Choosing a partner registers both players.${wildcardList().length ? ` Hyphenated names such as ${game.guests_allowed === false ? "-Standby-" : "-Guest-"} are shared placeholders.` : ""}${state.user.role === "admin" && available.some(m => partnerWildcardType(m.id) === "director") ? " Choose -Director- to assign directing duty instead." : ""}</p><p class="form-error" role="alert"></p><button type="submit" class="primary wide">${acting ? `Register for ${subject}` : own ? "Register partnership" : "Register"}</button></form>${own ? button(cancelLabel, "cancel", "text-button danger") : ""}`;
    return `<div class="dance-date-header"><div class="selected-date-number" aria-hidden="true"><span>${dateLabel(game.date,{month:"short"})}</span><strong>${Number(game.date.slice(-2))}</strong></div><div><p class="eyebrow">Dance card</p><h2>${esc(game.name || dateLabel(game.date, { weekday: "long", month: "long", day: "numeric" }))}</h2>${game.name ? `<p class="muted game-date-label">${dateLabel(game.date, { weekday: "long", month: "long", day: "numeric" })}</p>` : ""}<p class="muted">${timeLabel(game.time)} · Pacific time</p>${state.user.role === "admin" && !closed ? `<div class="game-admin-actions">${button("Edit game", "edit-game", "text-button")}${button("Delete game", "delete-game", "text-button danger")}</div>` : ""}</div></div>
      ${game.event_type === "teams" ? '<p class="team-intro"><strong>Team event</strong> · Register as a pair, then join another pair to make a team of four.</p>' : ""}${typeName(game) ? `<p class="team-intro"><strong>${esc(typeName(game))}</strong></p>` : ""}${game.online ? '<p class="team-intro"><strong>Online</strong> · This game is played online.</p>' : ""}${game.guests_allowed === false ? '<p class="team-intro"><strong>No guests</strong> · This game does not admit guests.</p>' : ""}
      <div class="registration-area">${registration}</div>${game.event_type === "teams" ? teamCard(game, own, pairs, name, closed) : `<div class="pair-heading"><h3>Registered pairs</h3><span>${pairs.length} ${pairs.length === 1 ? "pair" : "pairs"}</span></div>
      ${pairs.length ? `<ol class="pairs">${pairs.map(e => `<li>${esc(e.name)} + ${esc(name(e.partner_id))}${cardLink(e.member_id, e.partner_id)}</li>`).join("")}</ol>` : '<p class="empty-copy">No pairs yet. There’s a place for you.</p>'}`}
      ${singles.length ? `<div class="waiting"><h3>Looking for a partner</h3>${singles.map(e => `<p>${esc(e.name)}${e.member_id === schedulingMember().id ? acting ? " (selected person)" : " (you)" : ""}</p>`).join("")}</div>` : ""}
      ${directors.length ? `<div class="waiting"><h3>${directors.length === 1 ? "Director" : "Directors"}</h3>${directors.map(e => `<p>${esc(e.name)}${e.member_id === schedulingMember().id ? acting ? " (selected person)" : " (you)" : ""}</p>`).join("")}</div>` : ""}
      ${standbyMembers.length ? `<div class="waiting"><h3>Standby</h3>${standbyMembers.map(e => `<p>${esc(e.name)}${e.member_id === schedulingMember().id ? acting ? " (selected person)" : " (you)" : ""}</p>`).join("")}</div>` : ""}
      ${unavailableMembers.length ? `<div class="waiting"><h3>Unavailable</h3>${unavailableMembers.map(e => `<p>${esc(e.name)}${e.member_id === schedulingMember().id ? acting ? " (selected person)" : " (you)" : ""}</p>`).join("")}</div>` : ""}`;
  }
  function teamCard(game, own, pairs, name, closed) {
    const teams = (state.calendar.teams || []).filter(team => team.game_id === game.id);
    const occupied = new Set(teams.flatMap(team => team.memberIds));
    const mine = teams.find(team => team.memberIds.includes(schedulingMember().id));
    const waiting = pairs.filter(pair => !occupied.has(pair.member_id));
    const available = waiting.filter(pair => pair.member_id !== schedulingMember().id && pair.partner_id !== schedulingMember().id);
    const label = pair => `${name(pair.member_id)} + ${name(pair.partner_id)}`;
    const ownType = own ? partnerWildcardType(own.partner_id) : null;
    const complete = !!own?.partner_id && (!ownType || ownType === "guest");
    let controls = "";
    if (!closed) {
      if (mine) controls = `<div class="your-registration team-status"><p class="eyebrow">${actingForMember() ? `${esc(schedulingMember().name)}’s team is complete` : "Your team is complete"}</p><p>Both pairs are registered together.</p>${button("Leave team", "leave-team", "text-button danger")}</div>`;
      else if (complete && available.length) controls = `<form id="team-form" data-game="${game.id}" data-own-partner="${own.partner_id}" class="team-form"><label>Choose another pair<select name="pair" aria-label="Choose another pair" required><option value="">Select an available pair</option>${available.map(pair => `<option value="${pair.member_id}:${pair.partner_id}">${esc(label(pair))}</option>`).join("")}</select></label><p class="small-note">Forms the team immediately for all four players. No acceptance is required.</p><p class="form-error" role="alert"></p><button type="submit" class="primary wide">Form team</button></form>`;
      else controls = `<p class="team-help">${complete ? "This pair is registered. No other pair is available yet; check back to form a team." : ownType === "director" ? "Directors do not count as players on a team." : ownType ? "Unavailable and standby members cannot form teams." : "Register with a partner first. Then either player can combine with another registered pair."}</p>`;
    }
    return `${controls}<div class="pair-heading"><h3>Registered teams</h3><span>${teams.length} ${teams.length === 1 ? "team" : "teams"}</span></div>
      ${teams.length ? `<ol class="team-list">${teams.map((team, index) => `<li class="team-item ${team.id === mine?.id ? "own-team" : ""}"><div class="team-label">Team ${index + 1}${team.id === mine?.id ? `<span>${actingForMember() ? "Selected member’s team" : "Your team"}</span>` : ""}</div>${pairs.filter(pair => team.memberIds.includes(pair.member_id)).map(pair => `<p>${esc(label(pair))}${cardLink(pair.member_id, pair.partner_id)}</p>`).join("")}</li>`).join("")}</ol>` : '<p class="empty-copy">No complete teams yet.</p>'}
      <div class="pair-heading"><h3>Pairs seeking teammates</h3><span>${waiting.length}</span></div>
      ${waiting.length ? `<ol class="pairs">${waiting.map(pair => `<li>${esc(label(pair))}${cardLink(pair.member_id, pair.partner_id)}</li>`).join("")}</ol>` : '<p class="empty-copy">No pairs waiting for teammates.</p>'}`;
  }
  // Hides the dates whose players do not match the search words; every word must appear in a name.
  function applySearch() {
    const root = document.querySelector("#calendar-content");
    if (!root?.querySelectorAll) return;
    const words = String(state.dateSearch || "").toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const el of root.querySelectorAll("[data-people]")) {
      const ok = words.every(word => el.dataset.people.includes(word));
      if (ok) shown++;
      el.classList.toggle("search-hide", !ok);
    }
    for (const table of root.querySelectorAll("table.wildcard-schedule")) table.classList.toggle("search-hide", !table.querySelector("tbody tr:not(.search-hide)"));
    const empty = root.querySelector("[data-date-search-empty]");
    if (empty) empty.hidden = !words.length || shown > 0;
  }
  return { applySearch, shell, draw, danceCard, gameCard, paneView };
}
