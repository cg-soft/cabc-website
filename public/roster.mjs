// The Roster page: search, member list, contact card and the actions on that card.
// Loaded by app.js the first time someone opens the Roster. The page gives it what it needs through `host`.

// Whether a person matches the search. Punctuation in phone numbers is ignored only when the search itself looks like
// a phone number, so the digits in an email or street address don't bring up unrelated phone numbers.
export function rosterMatches(member, search) {
  const query = search.trim().toLowerCase();
  const phones = [member.homePhone, member.workPhone, member.cellPhone].map(value => String(value || "").toLowerCase());
  if (!query || [member.name, member.email, member.address, ...phones].some(value => String(value || "").toLowerCase().includes(query))) return true;
  const digits = query.replace(/\D/g, "");
  return digits.length >= 3 && /^[0-9 ().+-]+(?:(?:x|ext\.?) ?[0-9]*)?$/.test(query) && phones.some(value => value.replace(/\D/g, "").includes(digits));
}
export function createRoster(host) {
  const { state, app, api, esc, button, header, viewControl, sessionIdentity, isPhone, loadViewWildcards } = host;
  const phoneLine = (label, value) => value ? `<div><span class="roster-label">${label}</span> ${esc(value)}</div>` : "";
  function render() {
    document.title = "Roster | Chinese American Bridge Club";
    app.innerHTML = header(`<span class="identity">${esc(state.user.name)}</span>${viewControl()}${button("Log out", "logout", "quiet")}`, false, "roster-header") +
      `<main class="roster-page"><div class="roster-heading"><img class="print-logo" src="./club-logo.png" alt=""><div class="roster-title"><p class="eyebrow">People</p><h1 class="visually-hidden">Club roster</h1><label class="roster-search"><span class="visually-hidden">Search the roster</span><input type="search" data-roster-search placeholder="Search name, email, phone or address" autocomplete="off" maxlength="80" aria-controls="roster-content"></label></div>
      <div class="roster-controls"><label class="remember-device"><input type="checkbox" data-roster-no-guests><span>Exclude guests</span></label>${state.user.role === "admin" ? '<label class="remember-device"><input type="checkbox" data-roster-inactive><span>Include inactive people</span></label>' : ""}${button("Print", "print-roster", "primary")}</div></div>
      <div class="roster-layout"><div id="roster-content" aria-live="polite" aria-busy="true"><p>Loading the roster…</p></div><aside id="roster-detail" class="dance-card roster-detail" aria-label="Member details" tabindex="-1"></aside></div></main>`;
    document.querySelector("input[data-roster-search]")?.focus({ preventScroll: true });
    void loadViewWildcards();
    void load();
  }
  function draw() {
    const result = state.roster, container = document.querySelector("#roster-content");
    if (!result || !container) return;
    const query = (document.querySelector("input[data-roster-search]")?.value || "").trim().toLowerCase();
    const noGuests = document.querySelector("input[data-roster-no-guests]")?.checked;
    const pool = noGuests ? result.members.filter(member => !member.guest) : result.members;
    const members = pool.filter(member => rosterMatches(member, query));
    const printed = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "America/Los_Angeles" }).format(new Date(result.generatedAt));
      container.innerHTML = `<p class="roster-count">${query ? `${members.length} of ${pool.length}` : pool.length} ${pool.length === 1 && !query ? "person" : "people"}${query ? ` matching “${esc(query)}”` : ""}</p>${members.length ? "" : '<p class="empty-copy">No people match that search.</p>'}
        ${members.length ? `<table class="roster-table"><thead><tr><th scope="col">Name</th><th scope="col" class="roster-more">Phone</th><th scope="col" class="roster-more">Mailing address</th></tr></thead><tbody>
        ${members.map(member => `<tr data-action="roster-select" data-key="${esc(rosterKey(member))}"${rosterKey(member) === state.rosterSelected ? ' class="selected" aria-selected="true"' : ""}><td data-label="Member"><button type="button" class="roster-name-button"><strong>${esc(member.name)}</strong></button>${member.role === "admin" ? ' <span class="roster-tag">administrator</span>' : ""}${member.guest ? ' <span class="roster-tag">guest</span>' : ""}${member.active ? "" : ' <span class="roster-tag">inactive</span>'}<div class="roster-email">${esc(member.email)}</div></td>
          <td data-label="Phone" class="roster-more">${phoneLine("Home", member.homePhone)}${phoneLine("Work", member.workPhone)}${phoneLine("Cell", member.cellPhone)}</td>
          <td data-label="Address" class="roster-address roster-more">${esc(member.address)}</td></tr>`).join("")}</tbody></table>` : ""}
        <p class="roster-printed">Chinese American Bridge Club · Printed ${esc(printed)} by ${esc(result.printedBy)} · Confidential: for club business only.</p>`;
    drawDetail();
  }
  const rosterKey = member => String(member.id ?? member.email);
  // Open dates both you and this member have no entry for, from the calendar data (null when the server cannot say).
  function datesInCommon(member, calendar) {
    if (!calendar || member.id == null || !Array.isArray(calendar.upcomingGames) || !Array.isArray(calendar.memberAssignments) || !Array.isArray(calendar.upcomingEntries)) return null;
    const mine = new Set(calendar.memberAssignments.filter(row => row.memberId === state.user.id).map(row => row.gameId));
    const theirs = new Set(calendar.upcomingEntries.filter(row => row.memberId === member.id).map(row => row.gameId));
    return calendar.upcomingGames.filter(game => game.date >= calendar.today && !mine.has(game.gameId) && !theirs.has(game.gameId)).length;
  }
  function drawDetail() {
    const box = document.querySelector("#roster-detail");
    if (!box) return;
    const member = state.roster?.members.find(m => rosterKey(m) === state.rosterSelected);
    if (!member) { box.hidden = !state.rosterSelected && isPhone(); box.innerHTML = '<p class="muted">Select a person to see their contact details.</p>'; return; }
    box.hidden = false;
    const phones = [["Home", member.homePhone], ["Work", member.workPhone], ["Cell", member.cellPhone]].filter(([, v]) => v)
      .map(([label, v]) => `<div class="roster-contact-line"><span class="roster-label">${label}</span> <a href="tel:${esc(v.replace(/[^\d+]/g, ""))}">${esc(v)}</a></div>`).join("");
    const self = member.id === state.user.id;
    let find = "";
    if (member.active && !self && member.id != null) {
      const count = datesInCommon(member, state.rosterCalendar);
      find = count === 0 ? `<p class="small-note">No open dates in common right now.</p>`
        : `<div class="roster-find">${count != null ? `<p><strong>${count}</strong> open ${count === 1 ? "date" : "dates"} in common</p>` : ""}${button("Find dates together", "find-dates-together", "primary wide")}</div>`;
    }
    // Administrators can act for an active member or edit their details; both reuse the existing Acting for choice.
    const admin = state.user.role === "admin" && member.id != null && !self ? `<div class="roster-admin"><p class="eyebrow">Administrator</p>${member.active ? button("Act for this member", "roster-act-for", "quiet wide") : ""}${button("Edit details", "roster-edit-details", "quiet wide")}</div>` : "";
    box.innerHTML = `<p class="eyebrow">${member.guest ? "Guest" : "Member"}</p><h2>${esc(member.name)}</h2>${member.role === "admin" ? '<span class="roster-tag">administrator</span> ' : ""}${member.guest ? '<span class="roster-tag">guest</span> ' : ""}${member.active ? "" : '<span class="roster-tag">inactive</span>'}
      <div class="roster-contact-line"><a href="mailto:${esc(member.email)}">${esc(member.email)}</a></div>${phones}
      ${member.address ? `<div class="roster-contact-line roster-address">${esc(member.address)}</div>` : ""}
      ${!phones && !member.address ? '<p class="small-note">No phone or address on file.</p>' : ""}${find}${admin}`;
  }
  async function load() {
    const identity = sessionIdentity(), generation = state.generation;
    const container = document.querySelector("#roster-content");
    if (!container) return;
    container.setAttribute("aria-busy", "true");
    try {
      const inactive = document.querySelector("input[data-roster-inactive]")?.checked;
      const result = await api(`/roster${inactive ? "?inactive=1" : ""}`);
      if (sessionIdentity() !== identity || state.generation !== generation || !container.isConnected) return;
      state.roster = result;
      draw();
    } catch (error) {
      if (container.isConnected) container.innerHTML = `<p class="form-error" role="alert">${esc(error.message)}</p>`;
    } finally { if (container.isConnected) container.setAttribute("aria-busy", "false"); }
  }
  const selectedMember = () => state.roster?.members.find(m => rosterKey(m) === state.rosterSelected);
  // Chooses a member in the list and, once, fetches the calendar needed for the "open dates in common" count.
  async function select(key) {
    state.rosterSelected = key;
    draw();
    const box = document.querySelector("#roster-detail");
    host.scrollToPane(box);
    const identity = sessionIdentity();
    if (!state.rosterCalendar) {
      try {
        const calendar = await api("/calendar");
        if (sessionIdentity() === identity) { state.rosterCalendar = calendar; if (state.rosterSelected === key) drawDetail(); }
      } catch { /* the count is optional */ }
    }
  }
  return { render, draw, load, select, selectedMember };
}
