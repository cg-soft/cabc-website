// The Accounts page (administrators): add a member, and review and deactivate one.
// Loaded by app.js the first time an administrator opens Accounts or uses one of its buttons.
export function createAccounts(host) {
  const { state, app, api, esc, button, header, viewControl, dialog, openDialog, toast, loadViewWildcards, loadCalendar, clearIdentity } = host;
  function render() {
    document.title = "Accounts | Chinese American Bridge Club";
    app.innerHTML = header(`<span class="identity">${esc(state.user.name)}</span>${viewControl()}${button("Log out", "logout", "quiet")}`, false, "members-header") +
      `<main class="profile-page members-page"><div class="profile-heading"><p class="eyebrow">Administrators</p><h1>Accounts</h1></div>
      <section class="profile-section"><h2>Add a member</h2><p class="small-note">Create an account for a new member, then share the sign-in details privately.</p>${button("Add member", "add-member", "primary")}</section>
      <section class="profile-section"><h2>Deactivate a member</h2><p class="small-note">Block sign-in and remove future schedules. Past game records are kept.</p>${button("Deactivate member", "deactivate-member", "primary")}</section>
      <section class="profile-section"><h2>Administrator access</h2><p class="small-note">Make a member an administrator, or remove that access. You cannot remove your own, and the last administrator always stays.</p>${button("Change administrator access", "change-role", "primary")}</section>
      <section class="profile-section"><h2>Guests</h2><p class="small-note">Members invite guests from Invite a guest. Make a guest a full member here.</p>${button("Make guest a member", "make-member", "primary")}</section>
      <section class="profile-section"><h2>Reactivate</h2><p class="small-note">Bring a deactivated person back as a guest. They get an email to choose a new password; then make them a member above.</p>${button("Reactivate as guest", "reactivate-guest", "primary")}</section></main>`;
    void loadViewWildcards();
  }
  function addMember() {
    openDialog("Add a member", `<form id="member-form"><label>Full name<input name="name" required minlength="2" maxlength="80" autocomplete="off"></label><label>Email<input name="email" type="email" required maxlength="180" autocomplete="off"></label><label>Initial password<input name="password" type="password" required minlength="12" maxlength="128" autocomplete="new-password"></label><p class="small-note">Use at least 12 characters. Share the credentials privately with the member.</p><p class="form-error" role="alert"></p><button type="submit" class="primary wide">Create member</button></form>`);
  }
  async function chooseDeactivation() {
    const userId = state.user?.id;
    const result = await api("/members/manage");
    if (state.user?.id !== userId) return;
    const admins = result.members.filter(member => member.active && member.role === "admin").length;
    openDialog("Deactivate a member", `<p>Select an account to review before making any changes. This does not delete past game records.</p>
      <form id="deactivate-select-form"><label>Person<select name="memberId" aria-label="Person to deactivate" required><option value="">Choose a person</option>${result.members.map(member => {
        const last = member.active && member.role === "admin" && admins === 1;
        const suffix = !member.active ? " (inactive)" : last ? " (last active administrator)" : member.role === "admin" ? " (administrator)" : "";
        return `<option value="${member.id}" ${!member.active || last ? "disabled" : ""}>${esc(member.name)} · ${esc(member.email)}${esc(suffix)}${member.id === userId ? " (you)" : ""}</option>`;
      }).join("")}</select></label><p class="small-note">Inactive accounts and the last active administrator cannot be selected.</p><p class="form-error" role="alert"></p><button type="submit" class="primary wide">Review deactivation</button>${button("Cancel", "close-dialog", "quiet wide")}</form>`);
    dialog.querySelector('[name="memberId"]').focus();
  }
  async function chooseRole() {
    const userId = state.user?.id;
    const result = await api("/members/manage");
    if (state.user?.id !== userId) return;
    const people = result.members.filter(member => member.active && member.role !== "guest" && !/^-.*-$/.test(member.name));
    openDialog("Administrator access", `<p>Select a member to review before making any change.</p>
      <form id="role-select-form"><label>Member<select name="memberId" aria-label="Member" required><option value="">Choose a member</option>${people.map(member => {
        const mine = member.id === userId;
        return `<option value="${member.id}" data-role="${member.role}" ${mine ? "disabled" : ""}>${esc(member.name)} · ${esc(member.email)}${member.role === "admin" ? " (administrator)" : ""}${mine ? " (you)" : ""}</option>`;
      }).join("")}</select></label><p class="small-note">You cannot change your own access.</p><p class="form-error" role="alert"></p><button type="submit" class="primary wide">Review change</button>${button("Cancel", "close-dialog", "quiet wide")}</form>`);
    dialog.querySelector('[name="memberId"]').focus();
  }
  async function chooseGuest() {
    const userId = state.user?.id;
    const result = await api("/members/manage");
    if (state.user?.id !== userId) return;
    const guests = result.members.filter(member => member.active && member.role === "guest");
    openDialog("Make guest a member", guests.length ? `<p>Select a guest. One who has not registered yet is emailed a new link to finish registering.</p>
      <form id="guest-select-form"><label>Guest<select name="memberId" aria-label="Guest" required><option value="">Choose a guest</option>${guests.map(member =>
        `<option value="${member.id}"${member.pending ? " data-pending" : ""}>${esc(member.name)} · ${esc(member.email)}${member.pending ? " (not registered yet)" : ""}</option>`).join("")}</select></label>
      <p class="form-error" role="alert"></p><button type="submit" class="primary wide">Review change</button>${button("Cancel", "close-dialog", "quiet wide")}</form>`
      : `<p>There are no guests.</p>${button("Close", "close-dialog", "quiet wide")}`);
    dialog.querySelector("select, button")?.focus();
  }
  async function chooseReactivation() {
    const userId = state.user?.id;
    const result = await api("/members/manage");
    if (state.user?.id !== userId) return;
    const people = result.members.filter(member => !member.active && !/^-.*-$/.test(member.name));
    openDialog("Reactivate as guest", people.length ? `<p>Select a deactivated person. They return as a guest, with no administrator access.</p>
      <form id="reactivate-select-form"><label>Person<select name="memberId" aria-label="Person to reactivate" required><option value="">Choose a person</option>${people.map(member => `<option value="${member.id}">${esc(member.name)} · ${esc(member.email)}</option>`).join("")}</select></label>
      <p class="form-error" role="alert"></p><button type="submit" class="primary wide">Review change</button>${button("Cancel", "close-dialog", "quiet wide")}</form>`
      : `<p>There are no deactivated people.</p>${button("Close", "close-dialog", "quiet wide")}`);
    dialog.querySelector("select, button")?.focus();
  }
  function reviewReactivation(form, fields) {
    const option = form.querySelector(`[name="memberId"] option[value="${CSS.escape(String(fields.memberId))}"]`);
    if (!option) throw new Error("Choose a person.");
    const [name, email] = option.textContent.split(" · ");
    openDialog("Reactivate as guest", `<div class="deactivate-summary"><p><strong>${esc(name)}</strong></p><p>${esc(email)}</p></div>
      <p>The account is switched back on as a guest. The old password stops working and an invitation email lets them choose a new one. Cancelled future registrations do not return. You can then use Make guest a member.</p>
      <form id="reactivate-confirm-form" data-member="${esc(fields.memberId)}" data-name="${esc(name)}"><p class="form-error" role="alert"></p><button type="submit" class="primary wide">Reactivate as guest</button>${button("Cancel", "close-dialog", "quiet wide")}</form>`);
    dialog.querySelector('#reactivate-confirm-form [data-action="close-dialog"]').focus();
  }
  function reviewGuest(form, fields) {
    const option = form.querySelector(`[name="memberId"] option[value="${CSS.escape(String(fields.memberId))}"]`);
    if (!option || !option.value) throw new Error("Choose a guest.");
    const pending = option.hasAttribute("data-pending");
    const name = option.textContent.split(" · ")[0];
    openDialog("Make guest a member", `<div class="deactivate-summary"><p><strong>${esc(name)}</strong></p></div>
      <p>This guest becomes a full member: they can register for dates and appear in the roster. The change applies at once.${pending ? " They are emailed a link to choose a password and finish registering." : ""}</p>
      <form id="guest-confirm-form" data-member="${esc(fields.memberId)}" data-name="${esc(name)}"${pending ? " data-pending" : ""}><p class="form-error" role="alert"></p><button type="submit" class="primary wide">Make member</button>${button("Cancel", "close-dialog", "quiet wide")}</form>`);
  }
  function reviewRole(form, fields) {
    const option = form.querySelector(`[name="memberId"] option[value="${CSS.escape(String(fields.memberId))}"]`);
    if (!option) throw new Error("Choose a member.");
    const name = option.textContent.split(" · ")[0];
    const promote = option.dataset.role !== "admin";
    openDialog(promote ? "Make administrator" : "Remove administrator access", `<div class="deactivate-summary"><p><strong>${esc(name)}</strong></p></div>
      <p>${promote ? "This member will be able to manage accounts, games, documents and reports, and to act for other members. The change applies at once." : "This member will lose administrator access and be signed out on every device. Their account, password and games stay as they are."}</p>
      <form id="role-confirm-form" data-member="${esc(fields.memberId)}" data-role="${promote ? "admin" : "member"}" data-name="${esc(name)}"><p class="form-error" role="alert"></p><button type="submit" class="${promote ? "primary" : "danger-primary"} wide">${promote ? "Make administrator" : "Remove administrator access"}</button>${button("Cancel", "close-dialog", "quiet wide")}</form>`);
    dialog.querySelector('#role-confirm-form [data-action="close-dialog"]').focus();
  }
  async function review(id) {
    const userId = state.user?.id;
    const plan = await api(`/members/${id}/deactivate`);
    if (state.user?.id !== userId) return;
    const self = plan.member.id === userId;
    openDialog("Confirm deactivation", `<div class="deactivate-summary"><p><strong>${esc(plan.member.name)}</strong></p><p>${esc(plan.member.email)}</p></div>
      ${plan.member.active ? `<p>${plan.isWildcard ? "This is a shared placeholder account. Deactivating it removes its future assignments; affected members remain registered as singles." : "This will block sign-in, sign the member out on every device and remove them from available-partner lists."}</p>
      <ul class="deactivate-effects">${plan.isWildcard ? `<li>Remove <strong>${plan.assignmentCount}</strong> future assignment${plan.assignmentCount === 1 ? "" : "s"} across <strong>${plan.affectedGames}</strong> game${plan.affectedGames === 1 ? "" : "s"}.</li><li>Keep affected members registered as singles.</li><li>Preserve the account and all registrations before today.</li>` : `<li>Cancel <strong>${plan.registrationCount}</strong> registration${plan.registrationCount === 1 ? "" : "s"} for today or later (${esc(plan.today)}, Pacific time).</li><li>Dissolve <strong>${plan.teamCount}</strong> affected team${plan.teamCount === 1 ? "" : "s"}.</li><li>Keep former partners registered as singles and unaffected pairs together.</li><li>Preserve the account and all registrations before today.</li>`}</ul>
      ${self ? '<p class="form-error">You are deactivating your own account. You will be signed out and cannot sign in again.</p>' : ""}` : '<p>This account is already inactive. No further changes will be made.</p>'}
      ${!plan.canDeactivate && plan.member.active ? '<p class="form-error">The last active administrator cannot be deactivated.</p>' : ""}
      <form id="deactivate-confirm-form" data-member="${plan.member.id}" data-revision="${plan.revision}"><p class="form-error" role="alert"></p><button type="submit" class="danger-primary wide" ${!plan.canDeactivate ? "disabled" : ""}>Deactivate member</button>${button("Cancel", "close-dialog", "quiet wide")}</form>`);
    // Default keyboard focus to the non-destructive choice, never confirmation.
    dialog.querySelector('#deactivate-confirm-form [data-action="close-dialog"]').focus();
  }
  // Saves the Add member and Deactivate forms. Errors go back to the page's shared submit handler.
  async function submit(form, fields, submitButton) {
    if (form.id === "member-form") { await api("/members", "POST", fields); dialog.close(); await loadCalendar(); toast("Member created. Share their credentials privately."); }
    if (form.id === "role-select-form") reviewRole(form, fields);
    if (form.id === "guest-select-form") reviewGuest(form, fields);
    if (form.id === "reactivate-select-form") reviewReactivation(form, fields);
    if (form.id === "reactivate-confirm-form") {
      await api(`/members/${form.dataset.member}/reactivate`, "POST", { confirm: true });
      dialog.close(); toast(`${form.dataset.name} is back as a guest. An invitation email is on its way.`);
    }
    if (form.id === "guest-confirm-form") {
      await api(`/guests/${form.dataset.member}/promote`, "POST", { confirm: true });
      dialog.close(); toast(`${form.dataset.name} is now a member.${"pending" in form.dataset ? " A link to finish registering is on its way." : ""}`);
    }
    if (form.id === "role-confirm-form") {
      const result = await api(`/members/${form.dataset.member}/role`, "POST", { role: form.dataset.role, confirm: true });
      dialog.close();
      toast(result.unchanged ? `${form.dataset.name} already had that access.` : form.dataset.role === "admin" ? `${form.dataset.name} is now an administrator.` : `${form.dataset.name} is no longer an administrator.`);
    }
    if (form.id === "deactivate-select-form") await review(Number(fields.memberId));
    if (form.id === "deactivate-confirm-form") {
      dialog.dataset.memberPending = "true";
      dialog.querySelectorAll('[data-action="close-dialog"]').forEach(button => { button.disabled = true; });
      submitButton.textContent = "Deactivating…";
      const result = await api(`/members/${form.dataset.member}/deactivate`, "POST", { confirm: true, revision: form.dataset.revision });
      dialog.close();
      if (result.self) {
        clearIdentity();
        state.loginNotice = "Your account has been deactivated. Contact another club administrator if you need assistance.";
        location.hash = "#login";
      } else {
        await loadCalendar();
        toast(result.alreadyInactive ? "This member was already inactive." : "Member deactivated. Past game records have been preserved.");
      }
    }
  }
  // Puts the deactivation dialog back to normal once saving has finished, whether or not it worked.
  function settle(form, submitButton) {
    if (form.id !== "deactivate-confirm-form") return;
    delete dialog.dataset.memberPending;
    dialog.querySelectorAll('[data-action="close-dialog"]').forEach(control => { control.disabled = false; });
    if (submitButton.isConnected) submitButton.textContent = "Deactivate member";
  }
  return { render, addMember, chooseRole, chooseGuest, chooseReactivation, chooseDeactivation, review, submit, settle };
}
