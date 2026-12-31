// Guest pages: a member invites a guest (#guests), the guest registers from the emailed link (#welcome/<token>),
// and a signed-in guest sees the dates they were invited to (#calendar). Loaded by app.js the first time one is needed.
export function createGuests(host) {
  const { state, app, api, esc, button, header, viewControl, loadViewWildcards, toast, enter } = host;
  const dayFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" });
  const dayLabel = date => dayFormat.format(new Date(`${date}T12:00:00Z`));
  const timeLabel = time => { const [h, m] = time.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
  const MAX_DATES = 20;
  let busy = false;

  const shell = (body, title) => {
    document.title = `${title} | Chinese American Bridge Club`;
    app.innerHTML = header(`<span class="identity">${esc(state.user.name)}</span>${viewControl()}${button("Log out", "logout", "quiet")}`, false, "members-header") +
      `<main class="profile-page members-page guests-page">${body}</main>`;
  };
  const onPage = name => location.hash.slice(1) === name;

  // ---- A member invites guests --------------------------------------------------------------------
  const guestRow = (guest, admin) => `<li class="cc-card" data-guest="${guest.id}"><div class="cc-info"><h2>${esc(guest.name)}</h2>
      <p class="small-note">${esc(guest.email)} · ${!guest.active ? "Inactive" : guest.member ? "Member, has not finished registering" : guest.pending ? "Waiting for the guest to register" : "Registered"}${admin && !guest.mine && !guest.member ? ` · invited by ${esc(guest.inviter)}` : ""}</p>
      <p class="small-note">${guest.dates.length ? `${guest.member ? "Registered for" : "Invited to"}: ${guest.dates.map(d => esc(dayLabel(d.date))).join("; ")}` : "No upcoming dates."}</p></div>
      ${guest.pending && guest.active ? `<p class="cc-buttons"><button type="button" class="quiet small" data-gu="resend" data-guest="${guest.id}">${guest.member ? "Resend link" : "Resend invitation"}</button></p>` : ""}</li>`;

  async function renderInvite() {
    const generation = state.generation;
    shell('<p class="small-note" role="status">Loading…</p>', "Invite a guest");
    void loadViewWildcards();
    let calendar, guests;
    try { [calendar, guests] = [await api("/calendar"), (await api("/guests")).guests]; }
    catch (error) { if (onPage("guests")) shell(`<p class="form-error" role="alert">${esc(error.message || "Guests could not be loaded.")}</p>`, "Invite a guest"); return; }
    if (!onPage("guests") || generation !== state.generation) return;
    // Dates that already have a partner are left out, except those held by the Guest placeholder, which the named guest takes over.
    const placeholder = id => (calendar.wildcards || []).some(w => w.id === id && w.type === "guest");
    const paired = new Set(calendar.memberAssignments.filter(a => a.memberId === state.user.id && a.partnerId && !placeholder(a.partnerId)).map(a => a.gameId));
    const held = new Set(calendar.memberAssignments.filter(a => a.memberId === state.user.id && placeholder(a.partnerId)).map(a => a.gameId));
    const dates = calendar.upcomingGames.filter(g => g.guestsAllowed && !paired.has(g.gameId)).slice(0, 40);
    const picks = dates.length ? dates.map(g => `<label class="remember-device"><input type="checkbox" name="gu-date" value="${g.gameId}"><span>${esc(dayLabel(g.date))}, ${esc(timeLabel(g.time))}${g.gameName ? ` · ${esc(g.gameName)}` : ""}${held.has(g.gameId) ? " · replaces your Guest placeholder" : ""}</span></label>`).join("")
      : '<p class="small-note">You have no open dates that admit guests.</p>';
    const admin = state.user.role === "admin";
    shell(`<div class="cc-head"><h1>Invite a guest</h1>
      <p class="small-note">A guest plays as your partner on the dates you choose. We email them a link to choose a password. They see only the dates they are invited to, and they can cancel them.</p></div>
      <div class="cc-new-body" data-gu-form>
        <label>Guest's name<input data-gu-name maxlength="80" autocomplete="off"></label>
        <label>Guest's email<input data-gu-email type="email" maxlength="180" autocomplete="off"></label>
        <fieldset class="gu-dates"><legend>Playing dates (optional, up to ${MAX_DATES})</legend>${picks}</fieldset>
        <p class="form-error" role="alert" data-gu-error></p>
        <p class="cc-form-buttons"><button type="button" class="primary" data-gu="invite">Send invitation</button></p>
        <p class="small-note" data-gu-result role="status"></p>
      </div>
      <h2>${admin ? "All guests" : "Your guests"}</h2>
      <ul class="cc-list" data-gu-list>${guests.length ? guests.map(g => guestRow(g, admin)).join("") : ""}</ul>
      <p class="small-note" data-gu-none ${guests.length ? "hidden" : ""}>You have not invited anyone yet.</p>`, "Invite a guest");
  }

  async function invite(control) {
    const form = app.querySelector("[data-gu-form]"), error = form.querySelector("[data-gu-error]"), result = form.querySelector("[data-gu-result]");
    error.textContent = ""; result.textContent = "";
    const gameIds = [...form.querySelectorAll('input[name="gu-date"]:checked')].map(box => Number(box.value));
    if (gameIds.length > MAX_DATES) { error.textContent = `Choose at most ${MAX_DATES} dates.`; return; }
    const body = { name: form.querySelector("[data-gu-name]").value, email: form.querySelector("[data-gu-email]").value, gameIds };
    try {
      const out = await api("/guests", "POST", body);
      toast(out.mailed ? `Invitation sent to ${out.guest.email}.` : `${out.guest.name} has been invited to the dates you chose.`);
      const skipped = out.skipped.map(s => `${s.date ? dayLabel(s.date) : "A date"}: ${s.reason}`);
      await renderInvite();
      const note = app.querySelector("[data-gu-result]");
      if (note && skipped.length) note.textContent = `Not added: ${skipped.join(" ")}`;
    } catch (e) { error.textContent = e.message; }
  }

  // ---- The guest registers from the emailed link ---------------------------------------------------
  async function renderWelcome(token) {
    const generation = state.generation;
    document.title = "Welcome | Chinese American Bridge Club";
    const frame = body => { app.innerHTML = header('', false, "members-header") + `<main class="profile-page members-page guests-page">${body}</main>`; };
    frame('<p class="small-note" role="status">Checking your invitation…</p>');
    let info;
    try { info = await api(`/guest-invite?token=${encodeURIComponent(token)}`, "GET", undefined, "json", true); }
    catch (error) { if (generation === state.generation) frame(`<h1>Invitation</h1><p class="form-error" role="alert">${esc(error.message)}</p>`); return; }
    if (generation !== state.generation) return;
    frame(`<div class="cc-head"><h1>Welcome</h1><p class="small-note">Choose a password to finish setting up your ${info.member ? "member" : "guest"} account for ${esc(info.email)}. The other details are optional.</p></div>
      <div class="cc-new-body" data-gu-welcome data-token="${esc(token)}">
        <label>Your name<input data-gu-field="name" value="${esc(info.name)}" maxlength="80" autocomplete="name"></label>
        <label>Password (12 or more characters)<input data-gu-field="password" type="password" minlength="12" maxlength="128" autocomplete="new-password"></label>
        <label>Repeat the password<input data-gu-field="again" type="password" maxlength="128" autocomplete="new-password"></label>
        <label>Address (optional)<input data-gu-field="address" maxlength="200" autocomplete="street-address"></label>
        <label>Home phone (optional)<input data-gu-field="homePhone" type="tel" maxlength="40" autocomplete="tel"></label>
        <label>Work phone (optional)<input data-gu-field="workPhone" type="tel" maxlength="40"></label>
        <label>Cell phone (optional)<input data-gu-field="cellPhone" type="tel" maxlength="40"></label>
        <p class="form-error" role="alert" data-gu-error></p>
        <p class="cc-form-buttons"><button type="button" class="primary" data-gu="welcome">Create my account</button></p>
      </div>`);
  }

  async function welcome() {
    const box = app.querySelector("[data-gu-welcome]"), error = box.querySelector("[data-gu-error]");
    const value = key => box.querySelector(`[data-gu-field="${key}"]`).value;
    error.textContent = "";
    if (value("password") !== value("again")) { error.textContent = "The two passwords do not match."; return; }
    try {
      const result = await api("/guest-invite", "POST", { token: box.dataset.token, name: value("name"), password: value("password"),
        address: value("address"), homePhone: value("homePhone"), workPhone: value("workPhone"), cellPhone: value("cellPhone") });
      await enter(result);
    } catch (e) { error.textContent = e.message; }
  }

  // ---- The guest's own dates ------------------------------------------------------------------------
  async function renderDates() {
    const generation = state.generation;
    shell('<p class="small-note" role="status">Loading your dates…</p>', "My dates");
    let dates;
    try { dates = (await api("/guest/dates")).dates; }
    catch (error) { if (onPage("calendar")) shell(`<p class="form-error" role="alert">${esc(error.message || "Your dates could not be loaded.")}</p>`, "My dates"); return; }
    if (!onPage("calendar") || generation !== state.generation) return;
    shell(`<div class="cc-head"><h1>Your playing dates</h1><p class="small-note">The dates a member has invited you to play. You can cancel one if you cannot come.</p></div>
      <ul class="cc-list">${dates.map(d => `<li class="cc-card" data-game="${d.gameId}"><div class="cc-info"><h2>${esc(dayLabel(d.date))}</h2>
        <p class="small-note">${esc(timeLabel(d.time))}${d.name ? ` · ${esc(d.name)}` : ""}</p><p class="small-note">${d.partner ? `Playing with ${esc(d.partner)}` : "Partner to be confirmed"}</p></div>
        <p class="cc-buttons"><button type="button" class="quiet small danger" data-gu="cancel" data-game="${d.gameId}" data-date="${esc(d.date)}">Cancel</button></p></li>`).join("")}</ul>
      ${dates.length ? "" : '<p>You have no upcoming invitations.</p>'}`, "My dates");
  }

  async function act(control) {
    if (busy) return; busy = true; control.disabled = true;
    try {
      const name = control.dataset.gu;
      if (name === "invite") await invite(control);
      else if (name === "welcome") await welcome();
      else if (name === "resend") { await api(`/guests/${control.dataset.guest}/resend`, "POST", {}); toast("Email sent again."); }
      else if (name === "cancel") {
        if (!confirm(`Cancel your place on ${dayLabel(control.dataset.date)}? The member who invited you is told.`)) return;
        await api(`/games/${control.dataset.game}/entry`, "DELETE", {});
        toast("Your date was cancelled."); await renderDates();
      }
    } catch (e) { toast(e.message); }
    finally { busy = false; if (control.isConnected) control.disabled = false; }
  }
  app.addEventListener("click", event => { const control = event.target.closest?.("[data-gu]"); if (control) { event.preventDefault(); void act(control); } });
  app.addEventListener("keydown", event => {
    if (event.key !== "Enter" || !event.target.matches?.("[data-gu-field], [data-gu-name], [data-gu-email]")) return;
    const button = app.querySelector("[data-gu]"); if (button) { event.preventDefault(); void act(button); }
  });
  return { renderInvite, renderWelcome, renderDates };
}
