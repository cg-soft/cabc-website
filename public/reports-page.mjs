// The Reports page (administrators): the command-line reports as expandable sections.
// Loaded by app.js the first time an administrator opens Reports.
export function createReports(host) {
  const { state, app, api, esc, button, header, viewControl, loadViewWildcards } = host;
  const PERIODS = [[7, "7 days"], [30, "30 days"], [90, "90 days"], [365, "1 year"]];
  const stamp = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric" });
  let days = 30, open = new Set();
  const shell = body => {
    document.title = "Reports | Chinese American Bridge Club";
    app.innerHTML = header(`<span class="identity">${esc(state.user.name)}</span>${viewControl()}${button("Log out", "logout", "quiet")}`, false, "members-header") +
      `<main class="profile-page members-page reports-page"><div class="profile-heading"><p class="eyebrow">Administrators</p><h1>Reports</h1></div>${body}</main>`;
  };
  const section = (id, title, summary, content) =>
    `<details class="report" data-report="${id}"${open.has(id) ? " open" : ""}><summary><span>${title}</span><span class="report-count">${summary}</span></summary><div class="report-body">${content}</div></details>`;
  const table = (heads, rows, empty) => rows.length
    ? `<div class="report-scroll"><table class="report-table"><thead><tr>${heads.map(h => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`
    : `<p class="small-note">${empty}</p>`;
  function draw(data) {
    const { pairFrequency: pf, logins, neverLoggedIn: nl, roleChanges = [], actingActivity: acting = [] } = data;
    const pairs = section("pairs", "Pair frequency", `${pf.pairs.length} pair${pf.pairs.length === 1 ? "" : "s"}`,
      `<p class="small-note">Pairs registered together across all ${pf.games} games on record (${pf.past} past, ${pf.games - pf.past} upcoming).</p>` +
      table(["Pair", "Past", "Upcoming", "Last played"], pf.pairs.map(p => [esc(p.label), p.played, p.upcoming, p.last ? esc(day.format(new Date(`${p.last}T12:00:00Z`))) : "–"]), "No pairs registered yet."));
    const period = `<label class="report-period">Period<select data-report-days aria-label="Sign-in period">${PERIODS.map(([n, label]) => `<option value="${n}"${n === logins.days ? " selected" : ""}>${label}</option>`).join("")}</select></label>`;
    const signIns = section("logins", "Sign-ins", `${logins.rows.length} in ${logins.days} day${logins.days === 1 ? "" : "s"}`,
      `${period}<p class="small-note">${logins.rows.length} sign-in${logins.rows.length === 1 ? "" : "s"} by ${logins.distinct} ${logins.distinct === 1 ? "person" : "people"}, newest first (Pacific time).</p>` +
      table(["When", "Name", "Email"], logins.rows.map(r => [esc(stamp.format(new Date(r.createdAt))), esc(r.name), esc(r.email)]), "No sign-ins in this period."));
    const never = section("never", "Never signed in", `${nl.members.length} member${nl.members.length === 1 ? "" : "s"}`,
      `<p class="small-note">Active members with no recorded sign-in${nl.recordedSince ? ` (sign-ins are recorded since ${esc(day.format(new Date(nl.recordedSince)))})` : ""}.</p>` +
      table(["Member", "Email"], nl.members.map(m => [esc(m.name), esc(m.email)]), "Every active member has signed in."));
    const changes = section("roles", "Recent administrator changes", `${roleChanges.length} change${roleChanges.length === 1 ? "" : "s"}`,
      `<p class="small-note">Administrator changes, guest promotions and reactivations, newest first (Pacific time). Changes made on the server show “command line”.</p>` +
      table(["When", "Change", "Member", "By"], roleChanges.map(r => [esc(stamp.format(new Date(r.at))), ({ promoted: "Made administrator", demoted: "Removed administrator", "made member": "Made member", "reactivated as guest": "Reactivated as guest" })[r.action] || esc(r.action), esc(r.target), esc(r.actor)]), "No administrator changes recorded yet."));
    const WHAT = { "contact-details": "Changed contact details", "email-preferences": "Changed email preference", "password-reset": "Reset password",
      register: "Registered", cancel: "Cancelled registration", "form-team": "Formed a team", "leave-team": "Left a team" };
    const actingRows = acting.map(r => {
      const what = WHAT[r.action] || r.action;
      const detail = r.kind === "Scheduling" ? `game on ${esc(day.format(new Date(`${r.detail}T12:00:00Z`)))}` : esc(r.detail);
      return [esc(stamp.format(new Date(r.at))), `${esc(r.actor)} for ${esc(r.target)}`, `${what}${detail ? ` (${detail})` : ""}`];
    });
    const actingSection = section("acting", "Acting for activity", `${acting.length} action${acting.length === 1 ? "" : "s"}`,
      `<p class="small-note">What administrators did while acting for someone else: registrations, contact and email changes, and password resets. Newest first, up to 200 (Pacific time).</p>` +
      table(["When", "Who", "Action"], actingRows, "No acting-for activity recorded yet."));
    shell(pairs + signIns + never + changes + actingSection);
    app.querySelectorAll("details.report").forEach(el => el.addEventListener("toggle", () => { if (el.open) open.add(el.dataset.report); else open.delete(el.dataset.report); }));
    app.querySelector("[data-report-days]")?.addEventListener("change", async event => { days = Number(event.target.value); await load(); });
  }
  async function load() {
    const userId = state.user?.id;
    try {
      const data = await api(`/reports?days=${days}`);
      if (state.user?.id === userId && location.hash === "#reports") draw(data);
    } catch (error) {
      if (state.user?.id === userId && location.hash === "#reports")
        shell(`<p class="form-error" role="alert">${esc(error.message || "Reports could not be loaded.")}</p>`);
    }
  }
  function render() {
    shell('<p class="small-note" role="status">Loading reports…</p>');
    void loadViewWildcards();
    void load();
  }
  return { render };
}
