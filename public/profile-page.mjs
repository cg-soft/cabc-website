// The Profile page: contact details, email preferences and password, for the member or the administrator acting for one.
// Loaded by app.js the first time someone opens Profile. The page gives it what it needs through `host`.
export function createProfile(host) {
  const { state, app, api, esc, button, header, viewControl, viewList, optionList, sessionIdentity, actingForMember, drawActingControls, loadViewWildcards, toast } = host;
  async function render() {
    document.title = "Profile | Chinese American Bridge Club";
    const admin = state.user.role === "admin", identity = sessionIdentity(), generation = state.generation;
    app.innerHTML = header(`<span class="identity">${esc(state.user.name)}</span>${viewControl()}${button("Log out", "logout", "quiet")}`, false, "profile-header") +
      `<main class="profile-page"><div class="profile-heading"><p class="eyebrow">Your account</p><h1>Profile</h1></div>
      ${admin ? '<div id="acting-controls"></div>' : ""}
      <div id="profile-content" aria-live="polite" aria-busy="true"><p>Loading your profile…</p></div></main>`;
    void loadViewWildcards();
    if (admin) {
      // Acting for needs the member list, so refresh it before choosing whose profile to show.
      try {
        const result = await api("/calendar");
        if (sessionIdentity() !== identity || state.generation !== generation) return;
        state.calendar = result;
      } catch { /* Without the list the administrator still sees their own profile. */ }
      drawActingControls();
    }
    void load();
  }
  async function load() {
    const identity = sessionIdentity(), generation = state.generation;
    const container = document.querySelector("#profile-content");
    if (!container) return;
    container.setAttribute("aria-busy", "true");
    try {
      const id = actingForMember() ? state.actingMemberId : null;
      const data = await api(`/profile${id ? `?memberId=${id}` : ""}`);
      if (sessionIdentity() !== identity || state.generation !== generation || !container.isConnected) return;
      const feed = data.delegated || state.user.role === "guest" ? null : await api("/calendar/feed");
      if (sessionIdentity() !== identity || state.generation !== generation || !container.isConnected) return;
      // The start page list includes the shared schedules, so wait for their names.
      if (!data.delegated) await loadViewWildcards();
      if (sessionIdentity() !== identity || state.generation !== generation || !container.isConnected) return;
      container.innerHTML = sections(data, feed);
      wireFeed(container, feed);
    } catch (error) {
      if (sessionIdentity() !== identity || !container.isConnected) return;
      if (actingForMember()) {
        state.actingMemberId = null; drawActingControls();
        toast(error.message); void load(); return;
      }
      container.innerHTML = `<p class="form-error" role="alert">${esc(error.message)}</p>`;
    } finally { if (container.isConnected) container.setAttribute("aria-busy", "false"); }
  }
  // Calendar subscription (own profile only). The private link is shown once, when it is created.
  function feedSection(feed) {
    if (!feed) return "";
    return `<section class="profile-section" id="feed-section"><h2>Calendar subscription</h2>
      <p class="small-note">Subscribe once and your phone keeps a calendar of your games up to date by itself, including the past 30 days. Treat the link like a password: anyone who has it can see your games and partners.</p>
      <div class="feed-link" hidden><label>Your private link<input type="text" readonly data-feed-url aria-label="Private calendar link"></label>
        <div class="feed-actions"><a class="button primary" data-feed-subscribe>Subscribe on this device</a><button type="button" data-feed-copy>Copy link</button></div>
        <p class="small-note">On an iPhone you can also use Settings, Calendar, Accounts, Add Account, Other, Add Subscribed Calendar and paste the link. This link is only shown now.</p></div>
      <p class="form-error" role="alert"></p>
      <div class="feed-actions"><button type="button" class="primary" data-feed-create>${feed.active ? "Create a new link" : "Create link"}</button>${feed.active ? '<button type="button" data-feed-stop>Stop sharing</button>' : ""}</div>
      ${feed.active ? '<p class="small-note" data-feed-note>A link is active. Creating a new link stops the old one.</p>' : ""}</section>`;
  }
  function wireFeed(container, feed) {
    const section = container.querySelector("#feed-section");
    if (!section || !feed) return;
    const error = section.querySelector(".form-error");
    const run = async (control, task) => {
      error.textContent = ""; control.disabled = true;
      try { await task(); } catch (failure) { error.textContent = failure.message; } finally { control.disabled = false; }
    };
    section.querySelector("[data-feed-create]").addEventListener("click", event => run(event.currentTarget, async () => {
      if (feed.active && !confirm("Creating a new link stops the old one. Calendars using the old link will stop updating. Continue?")) return;
      const result = await api("/calendar/feed", "POST", {});
      const url = `${location.origin}${result.path}`;
      section.querySelector("[data-feed-url]").value = url;
      section.querySelector("[data-feed-subscribe]").href = `webcal://${location.host}${result.path}`;
      section.querySelector(".feed-link").hidden = false;
      section.querySelector("[data-feed-note]")?.remove();
      toast("Calendar link created.");
    }));
    section.querySelector("[data-feed-copy]")?.addEventListener("click", async () => {
      const field = section.querySelector("[data-feed-url]");
      try { await navigator.clipboard.writeText(field.value); toast("Link copied."); } catch { field.select(); toast("Select the link and copy it."); }
    });
    section.querySelector("[data-feed-stop]")?.addEventListener("click", event => run(event.currentTarget, async () => {
      if (!confirm("Stop sharing? Calendars using your link will stop updating.")) return;
      await api("/calendar/feed", "DELETE", {});
      toast("Calendar link stopped.");
      void load();
    }));
  }
  function sections(data, feed = null) {
    const other = data.delegated, name = esc(data.member.name);
    const attrs = `data-member="${data.member.id}" data-delegated="${other}" data-name="${name}"`;
    const who = other ? `${name}’s` : "your";
    const contact = `<form id="profile-contact-form" ${attrs}>
          <label>Mailing address<textarea name="address" rows="4" maxlength="300" autocomplete="street-address">${esc(data.contact.address)}</textarea></label>
          <label>Home phone<input name="homePhone" type="tel" maxlength="40" autocomplete="${other ? "off" : "tel-national"}" value="${esc(data.contact.homePhone)}"></label>
          <label>Work phone<input name="workPhone" type="tel" maxlength="40" autocomplete="off" value="${esc(data.contact.workPhone)}"></label>
          <label>Cell phone<input name="cellPhone" type="tel" maxlength="40" autocomplete="${other ? "off" : "tel"}" value="${esc(data.contact.cellPhone)}"></label>
          <p class="small-note">All optional. Phone numbers may include an extension, such as (415) 555-0123 x45. Clear a box to remove it.</p>
          <p class="form-error" role="alert"></p><button type="submit" class="primary wide">Save contact details</button></form>`;
    const email = `<form id="profile-email-form" ${attrs}><label>Registration and cancellation emails<select name="enabled" aria-label="Registration and cancellation emails"><option value="true"${data.emailEnabled ? " selected" : ""}>On (default)</option><option value="false"${data.emailEnabled ? "" : " selected"}>Off</option></select></label>
          <p class="small-note">Includes partner registrations, cancellations and cancelled games. Turning emails off does not change registrations.</p>
          <p class="form-error" role="alert"></p><button type="submit" class="primary wide">Save email preferences</button></form>`;
    const password = other ? `<form id="profile-password-form" ${attrs}>
          <label>Your administrator password<input name="currentPassword" type="password" autocomplete="current-password" required maxlength="128"></label>
          <label>${name}’s new password<input name="newPassword" type="password" autocomplete="new-password" required minlength="12" maxlength="128"></label>
          <label>Confirm new password<input name="confirmPassword" type="password" autocomplete="new-password" required minlength="12" maxlength="128"></label>
          <p class="small-note">Use 12 to 128 characters. Share the new password privately; it is not emailed. Their registrations stay unchanged.</p>
          <label class="remember-device"><input name="confirm" type="checkbox" value="true" required><span>Change this member’s password and sign them out on every device.</span></label>
          <p class="form-error" role="alert"></p><button type="submit" class="primary wide">Change member’s password</button></form>`
      : `<form id="profile-password-form" ${attrs}>
          <label>Current password<input name="currentPassword" type="password" autocomplete="current-password" required maxlength="128"></label>
          <label>New password<input name="newPassword" type="password" autocomplete="new-password" required minlength="12" maxlength="128"></label>
          <label>Confirm new password<input name="confirmPassword" type="password" autocomplete="new-password" required minlength="12" maxlength="128"></label>
          <p class="small-note">Use 12 to 128 characters. After changing your password, you’ll be signed out on all devices, including this one.</p>
          <p class="form-error" role="alert"></p><button type="submit" class="primary wide">Update password</button></form>`;
    const start = other ? "" : `<section class="profile-section"><h2>Start page</h2><form id="profile-start-form">
          <label>Start on<select name="view">${optionList(viewList(), data.startView)}</select></label>
          <p class="small-note">Opens after you log in, and when you select the club logo or leave the slideshow.</p>
          <p class="form-error" role="alert"></p><button type="submit" class="primary wide">Save start page</button></form></section>`;
    return `${other ? `<section class="acting-context" role="status" aria-label="Administrator editing"><div><strong>Editing ${name}’s profile</strong><span>Signed in as ${esc(state.user.name)}. Changes to contact details, email preferences and password are logged.</span></div></section>` : ""}
      <p class="profile-identity"><strong>${name}</strong><span>${esc(data.member.email)}</span></p>
      <section class="profile-section"><h2>Contact details</h2><p class="small-note">Optional. These details appear on the club roster, which every member can view and print.</p>${contact}</section>
      <section class="profile-section"><h2>Email notifications</h2>${email}</section>
      ${start}
      ${feedSection(feed)}
      <section class="profile-section"><h2>Password</h2>${password}</section>`;
  }
  // Saves one of the three Profile forms. Errors go back to the page's shared submit handler.
  async function submit(form, fields, submitButton) {
    if (form.id === "profile-contact-form") {
      const delegated = form.dataset.delegated === "true";
      const result = await api("/profile", "PATCH", { ...fields, ...(delegated ? { memberId: Number(form.dataset.member) } : {}) });
      for (const key of ["address", "homePhone", "workPhone", "cellPhone"]) form.elements[key].value = result.contact[key];
      toast(delegated ? `Contact details saved for ${result.member.name}.` : "Contact details saved.");
      return;
    }
    if (form.id === "profile-email-form") {
      const delegated = form.dataset.delegated === "true";
      const result = await api("/email/preferences", "PATCH", { enabled: fields.enabled === "true", ...(delegated ? { memberId: Number(form.dataset.member) } : {}) });
      toast(`${delegated ? `${form.dataset.name}: email` : "Email"} notifications are ${result.enabled ? "on" : "off"}.`);
      return;
    }
    if (form.id === "profile-start-form") {
      state.startView = (await api("/profile/start-view", "PATCH", { view: fields.view })).startView;
      toast("Start page saved.");
      return;
    }
    if (form.id === "profile-password-form") {
      if (fields.newPassword !== fields.confirmPassword) throw new Error("The new passwords do not match.");
      if (form.dataset.delegated === "true") {
        await api(`/members/${Number(form.dataset.member)}/password`, "POST", {
          currentPassword: fields.currentPassword, newPassword: fields.newPassword,
          confirmPassword: fields.confirmPassword, confirm: fields.confirm === "true" });
        form.reset();
        toast(`Password changed for ${form.dataset.name}. Share it privately; the member is signed out on all devices.`);
        return;
      }
      if (fields.newPassword === fields.currentPassword) throw new Error("Choose a new password different from your current password.");
      submitButton.textContent = "Updating…";
      await api("/password", "POST", fields);
      form.reset();
      host.passwordChanged();
      return;
    }
  }
  return { render, load, submit };
}
