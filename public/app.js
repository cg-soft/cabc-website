(() => {
  const FRONTEND_VERSION = "1.0.1+ecf0578f8171";
  const EXPECTED_BACKEND_VERSION = "1.0.1+c9da145f7528";
  // Newest first; dates describe source updates, not an installation's upload date.
  // Add a concise entry here when releasing a user-visible website change.
  const WEBSITE_CHANGES = [
    ["2026-12-10", "Playing dates heading and its Help, Export and Add buttons show only in Calendar view."],
    ["2026-12-10", "Clicking the club logo returns to the Calendar and clears any Acting for choice."],
    ["2026-12-10", "My Own Dates, Standby, Director and Game Types views have a Print button."],
    ["2026-12-10", "Open Dates can be narrowed to the dates you and a possible partner both have open."],
    ["2026-12-10", "Added a Game Types view for administrators to list upcoming dates by ACBL type."],
    ["2026-12-10", "Added an Open Dates view listing the upcoming dates you have not registered for."],
    ["2026-12-10", "Replaced Home with the View menu, which also has an Accounts page for administrators."],
    ["2026-12-10", "The View menu now holds the calendar, schedules, Documents, Profile, Roster and About."],
    ["2026-12-10", "The roster page has a search box for names, email, phones and addresses, ready to type."],
    ["2026-12-09", "Dates now have an ACBL game type, such as Club Championship or STaC, which can be changed later."],
    ["2026-11-29", "Added a Profile page with contact details, and a printable roster for all members."],
    ["2026-11-26", "Email notices now use the email address of the member who triggered them as Reply-To."],
    ["2026-11-26", "Remembered sign-in now renews for 30 days on each visit."],
    ["2026-11-25", "Replaced the homepage slides with a second club collage, with a taller version for phones."],
    ["2026-11-22", "Added administrator-only -Director- assignments."],
    ["2026-11-19", "Added the CABC 65 collage to the homepage slideshow."],
    ["2026-11-17", "Added a six-step Help guide with expandable screenshots."],
    ["2026-11-16", "Added dated change history to About."],
    ["2026-11-16", "Grouped schedules by year; compacted pair/team rows."],
    ["2026-11-16", "Added My Own Dates for current and future games."],
    ["2026-11-13", "Added in-page PDF reading."],
    ["2026-11-12", "Added member-only and administrator-only documents."],
    ["2026-11-11", "Added administrator-selected password resets."],
    ["2026-11-02", "Updated club details and independent version checks."],
    ["2026-10-31", "Added optional 30-day remembered sign-in."],
    ["2026-10-31", "Excluded your own actions from email notifications."],
    ["2026-10-30", "Added opt-out registration and cancellation emails."],
    ["2026-10-29", "Added iPhone Home Screen support."],
    ["2026-10-27", "Added administrator scheduling for other members."],
    ["2026-10-27", "Added administrator game editing and deletion."],
    ["2026-10-27", "Added Guest, Standby and Unavailable placeholders."],
    ["2026-10-24", "Added member deactivation while preserving past records."],
    ["2026-10-24", "Added four-player teams formed from registered pairs."],
    ["2026-10-24", "Added personal calendar export for upcoming games."],
    ["2026-10-22", "Added member password changes and CSV member import."],
    ["2026-10-22", "Added game names and upcoming-month navigation."],
    ["2026-10-20", "Introduced the member calendar and dance cards."]
  ];
  const app = document.querySelector("#app"), dialog = document.querySelector("#dialog");
  const state = { token: null, csrfToken: null, user: null, config: null, month: null, selected: null, calendar: null, generation: 0, loginNotice: null, showWildcard: null, partnerPrefill: null, viewWildcards: null, actingMemberId: null, schedulingPending: false };
  let authRevision = 0, initialRestoreStarted = false;
  const documentUrls = new Set();
  let activeDocumentViewer = null, documentViewOpen = false, documentOpenRevision = 0;
  function clearDocumentUrls() {
    documentOpenRevision++; documentViewOpen = false;
    activeDocumentViewer?.destroy(); activeDocumentViewer = null;
    for (const url of documentUrls) URL.revokeObjectURL(url);
    documentUrls.clear();
  }
  const sessionIdentity = () => state.token || state.csrfToken;
  function clearIdentity() {
    clearDocumentUrls(); state.documents = null;
    authRevision++;
    state.token = null; state.csrfToken = null; state.user = null;
    state.calendar = null; state.viewWildcards = null; state.actingMemberId = null; state.showWildcard = null; state.partnerPrefill = null; state.openPartnerId = null; state.openDetail = null; state.rosterSelected = null; state.rosterCalendar = null;
  }
  function acceptIdentity(result) {
    clearDocumentUrls(); state.documents = null;
    authRevision++;
    state.token = result.token || null; state.csrfToken = result.csrfToken || null;
    state.user = result.member; state.calendar = null; state.selected = null;
    state.month = null; state.showWildcard = null; state.actingMemberId = null;
  }
  dialog.addEventListener("close", () => { if (!dialog.open) { dialog.replaceChildren(); state.editFromTypes = false; } });
  dialog.addEventListener("cancel", event => {
    if (dialog.dataset.passwordPending === "true" || dialog.dataset.memberPending === "true" || dialog.dataset.gamePending === "true" || state.schedulingPending) event.preventDefault();
  });
  let slideTimer, toastTimer, slide = 0, paused = false;
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dateLabel = (value, options = { month: "long", day: "numeric" }) => new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(new Date(`${value}T12:00:00Z`));
  const timeLabel = (value) => { const [h, m] = value.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
  const brand = '<span class="brand">Chinese American<br>Bridge Club</span>';
  const button = (label, action, cls = "") => `<button type="button" class="${cls}" data-action="${action}">${label}</button>`;
  const installHelp = () => `<p class="install-help">${button("Add this calendar to your iPhone", "install-app", "text-button")}</p>`;
  const defaultGameDate = () => {
    const firstOfMonth = `${state.month || state.config.today.slice(0, 7)}-01`;
    return firstOfMonth > state.config.today ? firstOfMonth : state.config.today;
  };
  const wildcardList = () => state.calendar?.wildcards || state.viewWildcards || [];
  // One View menu moves between every member screen; the calendar and schedules share the #calendar route.
  const currentView = () => {
    const screen = location.hash.slice(1);
    if (screen !== "calendar") return screen;
    return typeof state.showWildcard === "string" ? state.showWildcard : state.showWildcard ? `w${state.showWildcard}` : "calendar";
  };
  const viewOptions = () => {
    const current = currentView(), option = (value, label) => `<option value="${value}"${value === current ? " selected" : ""}>${esc(label)}</option>`;
    return [option("calendar", "Calendar"), option("own", "My Own Dates"), option("open", "Open Dates"), ...(state.user?.role === "admin" ? [option("types", "Game Types")] : []), ...wildcardList().map(w => option(`w${w.id}`, w.name)),
      option("documents", "Documents"), option("profile", "Profile"), option("roster", "Roster"), ...(state.user?.role === "admin" ? [option("members", "Accounts")] : []), option("about", "About")].join("");
  };
  const viewControl = () => `<label class="acting-identity view-picker"><span>View</span><select data-view aria-label="View">${viewOptions()}</select></label>`;
  function drawViewBar() {
    const select = document.querySelector("select[data-view]");
    if (select) select.innerHTML = viewOptions();
  }
  // Pages other than the calendar learn the shared schedules in the background.
  async function loadViewWildcards() {
    if (state.calendar || state.viewWildcards) return;
    const identity = sessionIdentity();
    try {
      const result = await api("/calendar");
      if (sessionIdentity() !== identity) return;
      state.viewWildcards = result.wildcards || []; drawViewBar();
    } catch { /* The View menu still offers the fixed screens. */ }
  }
  const wildcardById = id => wildcardList().find(w => w.id === id) || null;
  const partnerWildcardType = id => wildcardById(id)?.type || null;
  const wildcardStatus = { guest: "Playing with a guest", standby: "On standby", unavailable: "Unavailable", director: "Directing" };
  const schedulingMember = () => (actingForMember() && state.calendar?.members?.find(member => member.id === state.actingMemberId)) || state.user;
  // Fail closed when new browser assets are paired with a server that has not
  // been upgraded/restarted: older servers ignore memberId on scheduling writes.
  const actingForMember = () => state.user?.role === "admin" && state.actingMemberId !== null && !!state.calendar?.registrationRevisions;
  const schedulingFields = gameId => actingForMember() ? {
    memberId: state.actingMemberId, revision: state.calendar.registrationRevisions?.[gameId], confirm: true
  } : {};
  function drawActingControls() {
    const container = document.querySelector("#acting-controls");
    if (!container) return;
    container.hidden = location.hash === "#calendar" && state.showWildcard !== null && state.showWildcard !== "own" && state.showWildcard !== "open";
    const restoreFocus = document.activeElement === container.querySelector("select");
    const status = document.querySelector("#acting-status");
    if (status) status.replaceChildren();
    const identity = `<span class="identity">${esc(state.user?.name)}</span>`;
    if (state.user?.role !== "admin") { container.innerHTML = identity; state.actingMemberId = null; return; }
    if (!state.calendar) { container.innerHTML = identity; return; }
    if (!state.calendar.registrationRevisions) {
      state.actingMemberId = null;
      container.innerHTML = identity;
      if (status) status.innerHTML = '<p class="small-note acting-unavailable" role="status">Acting for is unavailable until the updated server is running. Complete the server upgrade and restart, then reload this page. Scheduling remains for your own account.</p>';
      return;
    }
    if (state.actingMemberId !== null && !state.calendar.members.some(member =>
      member.id === state.actingMemberId && member.active !== 0 && !wildcardById(member.id))) {
      state.actingMemberId = null;
      toast("That member is no longer available. Scheduling has returned to Myself.");
    }
    const members = state.calendar.members.filter(member => member.active !== 0 && member.id !== state.user.id && !wildcardById(member.id));
    const selected = schedulingMember();
    container.innerHTML = `<label class="acting-identity"><span>Acting for</span><select data-acting="member" aria-label="Acting for">
      <option value="">Myself (${esc(state.user.name)})</option>${members.map(member => `<option value="${member.id}"${member.id === state.actingMemberId ? " selected" : ""}>${esc(member.name)} · #${member.id}</option>`).join("")}
      </select>${actingForMember() ? `<span class="acting-signed-in">Signed in as ${esc(state.user.name)}</span>` : ""}</label>`;
    if (status && actingForMember()) status.innerHTML = `<section class="acting-context" role="status" aria-label="Administrator scheduling"><div><strong>Acting for ${esc(selected.name)}</strong><p>Registration and team controls below apply to this member. Signed in as ${esc(state.user.name)}. Changes are recorded.</p></div>${button("Return to myself", "acting-reset", "text-button")}</section>`;
    container.querySelector("select").disabled = state.schedulingPending;
    if (restoreFocus && !state.schedulingPending) container.querySelector("select").focus();
  }
  // A partnership row appears once: real pairs via the lower member id, guest
  // placeholders via their single one-directional row. Other wildcards are
  // member states, not pairs. Placeholder-owned rows are never listed.
  const pairRowsFor = list => list.filter(e => e.partner_id && !wildcardById(e.member_id) &&
    (partnerWildcardType(e.partner_id) === "guest" || (!partnerWildcardType(e.partner_id) && e.member_id < e.partner_id)));
  function toast(message) {
    clearTimeout(toastTimer); const el = document.querySelector("#toast");
    el.textContent = message; el.classList.add("visible");
    toastTimer = setTimeout(() => el.classList.remove("visible"), 5000);
  }
  async function api(route, method = "GET", body, format = "json", quietUnauthorized = false, extraHeaders = {}) {
    if (window.navigator?.onLine === false) throw new Error("You’re offline. Reconnect to the internet and try again. No changes have been sent.");
    const binary = typeof Blob !== "undefined" && body instanceof Blob;
    const requestIdentity = sessionIdentity();
    let response;
    try { response = await fetch(`${window.CABC_API || ""}/api${route}`, {
      method, credentials: "same-origin", cache: "no-store", headers: {
        ...(body !== undefined ? { "Content-Type": binary ? "application/pdf" : "application/json" } : {}),
        ...extraHeaders,
        ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
        ...(state.csrfToken && method !== "GET" ? { "X-CSRF-Token": state.csrfToken } : {})
      }, body: binary ? body : body !== undefined ? JSON.stringify(body) : undefined
    }); } catch {
      throw new Error("Unable to connect to the club. Check your connection and try again. If you were saving a change, refresh the calendar to check whether it was saved.");
    }
    const result = response.ok && format === "blob" ? await response.blob() : await response.json();
    if (!response.ok) {
      if (response.status === 401 && route !== "/login" && !quietUnauthorized && sessionIdentity() === requestIdentity) {
        clearIdentity();
        if (dialog.open) dialog.close();
        location.hash = "#login";
      }
      throw new Error(result.error || "Unable to complete that request.");
    }
    return result;
  }
  const header = (controls, home = false, extraClass = "") => `<header class="site-header ${home ? "over-photo" : ""} ${extraClass}">${brand}<nav aria-label="Main navigation">${controls}</nav></header>`;
  function route() {
    clearDocumentUrls();
    if (!initialRestoreStarted) { initialRestoreStarted = true; void restoreRememberedSession(); }
    state.generation++;
    clearInterval(slideTimer);
    if (dialog.open) dialog.close();
    const screen = location.hash.slice(1) || "home";
    document.body.className = screen === "home" ? "home" : "";
    if (screen.startsWith("email-opt-out/")) renderEmailOptOut(screen.slice("email-opt-out/".length));
    else if (screen === "email-opted-out") {
      document.title = "Email preferences | Chinese American Bridge Club";
      app.innerHTML = header(button("Home", "home", "quiet")) + '<main class="simple-page"><h1>Email notifications stopped</h1><p>You will no longer receive registration and cancellation emails. Your game registrations have not changed.</p><p>Sign in and open Email notifications to turn them back on.</p>' + button("Sign in", "login", "primary") + '</main>';
    }
    else if (screen === "login" && state.user) { location.hash = "#calendar"; return; }
    else if (screen === "home") renderHome();
    else if (screen === "about") renderAbout();
    else if (screen === "help") renderHelp();
    else if (screen === "calendar" && state.user) renderCalendar();
    else if (screen === "documents" && state.user) renderDocuments();
    else if (screen === "profile" && state.user) renderProfile();
    else if (screen === "roster" && state.user) renderRoster();
    else if (screen === "members" && state.user) { if (state.user.role !== "admin") { location.hash = "#calendar"; return; } renderMembers(); }
    else renderLogin();
    window.scrollTo(0, 0);
  }
  function renderHome() {
    document.title = "Chinese American Bridge Club";
    const slides = [
      { file: "cabc-65.webp", alt: "Six club anniversary photos on green felt, centered on the group holding the CABC 65 sign.", note: "CABC 65th anniversary", collage: true },
      { file: "cabc-collage-2.webp", alt: "Club photos on green felt, centered on a group of members laughing together, with a bridge game, two members and the Harriet Kwong Memorial Trophy around it.", note: "Club members and trophy", collage: true, portrait: "cabc-collage-2-portrait.webp" }
    ];
    const counter = () => `${String(slide + 1).padStart(2, "0")} <span>/ ${String(slides.length).padStart(2, "0")}</span>`;
    app.innerHTML = `
      <main class="home-scene">
        <figure class="slideshow" tabindex="0" aria-label="Bridge club slideshow. Press Space to pause or resume.">
          ${slides.map(({ file, alt, collage, portrait }, i) => {
            const img = `<img class="slide${collage ? " slide-collage" : ""}${portrait ? " slide-has-portrait" : ""}${i === slide ? " active" : ""}" src="./slides/${file}" alt="${alt}" aria-hidden="${i !== slide}"${i !== slide ? ' fetchpriority="low" decoding="async"' : ""}>`;
            return portrait ? `<picture><source media="(max-aspect-ratio: 3/5)" srcset="./slides/${portrait}">${img}</picture>` : img;
          }).join("")}
          <figcaption><span class="slide-counter">${counter()}</span><span class="slide-note"><span class="slide-credit">${slides[slide].note}</span><span class="pause-hint"> · Space to pause</span></span></figcaption>
        </figure>
        ${header(button("About", "about", "photo-outline") + button("Help", "help", "photo-outline") + button("Login", "login", "photo-solid"), true, "home-with-help")}
      </main>`;
    const figure = app.querySelector("figure");
    paused = false;
    figure.addEventListener("focus", () => { paused = true; });
    figure.addEventListener("keydown", (event) => { if (event.code === "Space") { event.preventDefault(); paused = !paused; toast(paused ? "Slideshow paused." : "Slideshow resumed."); } });
    slideTimer = setInterval(() => {
      if (paused || document.hidden || figure.matches(":hover") || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      slide = (slide + 1) % slides.length;
      figure.querySelectorAll(".slide").forEach((img, i) => {
        img.classList.toggle("active", i === slide);
        img.setAttribute("aria-hidden", String(i !== slide));
      });
      figure.querySelector(".slide-counter").innerHTML = counter();
      figure.querySelector(".slide-credit").textContent = slides[slide].note;
    }, 6500);
  }
  function renderHelp() {
    document.title = "Help | Chinese American Bridge Club";
    const next = state.user ? button("Back to calendar", "calendar", "primary") : button("Go to login", "login", "primary");
    const steps = [
      ["Open the club website", "Go to cabc.club and select Login at the top of the home page.", "The club home page with an arrow pointing to Login.", 2055, 1598],
      ["Enter your email and password", "Use the email address and password for your club account, then select Login. If you need a password or a reset, contact your club administrator.", "The sign-in form with the Email and Password fields and the Login button marked.", 2056, 1593],
      ["Find the right month", "On Playing dates, use the left or right arrow beside Upcoming to move through the calendar.", "The playing calendar with an arrow pointing to the month navigation.", 2063, 1587],
      ["Select a playing date", "Select the date you want to play. The dance card shows the game details and the pairs already registered.", "A playing date selected in the calendar, with its dance card to the right.", 2053, 1599],
      ["Choose your partner", "Under Join this game, open the partner dropdown and select the person you want to play with.", "The partner dropdown open on the dance card.", 2061, 1591],
      ["Register the pair", "Select Register to sign up both players. Your partner will get an email if their notifications are enabled. Either player can cancel the registration later.", "The dance card with a partner selected and an arrow pointing to Register.", 2048, 1598]
    ];
    const list = (start, end) => `<ol class="help-steps" start="${start + 1}">${steps.slice(start, end).map(([title, copy, alt, width, height], index) => {
      const step = start + index + 1;
      return `<li class="help-step"><div class="help-step-number" aria-hidden="true">${step}</div>
      <div class="help-step-copy"><h3>${title}</h3><p>${copy}</p></div>
      <details class="help-shot"><summary aria-label="Screenshot for step ${step}: ${title}"><span class="help-shot-closed">Show screenshot</span><span class="help-shot-open">Hide screenshot</span></summary>
      <img loading="lazy" decoding="async" src="./help/step-${step}.png" alt="${alt}" width="${width}" height="${height}"></details></li>`;
    }).join("")}</ol>`;
    app.innerHTML = header(button("Home", "home", "quiet") + (state.user ? button("Calendar", "calendar", "primary") : button("Login", "login", "primary"))) + `
      <main class="help-page">
        <div class="help-intro"><p class="eyebrow">Member guide · Six steps</p><h1>Help with the club website</h1>
        <p>Learn how to sign in, choose a playing date, and register with a partner. Select <strong>Show screenshot</strong> on any step to see the desktop example. The layout may look different on a phone.</p></div>
        <section class="help-section" aria-labelledby="help-sign-in"><h2 id="help-sign-in">Sign in</h2>${list(0, 2)}</section>
        <section class="help-section" aria-labelledby="help-register"><h2 id="help-register">Register with a partner</h2>${list(2, 6)}</section>
        <aside class="help-footer"><p><strong>Not ready to pick a partner?</strong> Use the same dropdown to choose Standby or mark yourself Unavailable.</p>${next}</aside>
      </main>`;
  }
  function renderAbout() {
    document.title = "About | Chinese American Bridge Club";
    app.innerHTML = header(state.user ? viewControl() + button("Log out", "logout", "quiet") : button("Home", "home", "quiet") + button("Login", "login", "primary")) +
      `<main class="simple-page about-page"><h1>About the club</h1>
      <p>The Chinese American Bridge Club is an invitational club offering sanctioned ACBL games every Monday at 11:30 AM. It is the oldest club in San Francisco, founded more than 65 years ago. Its uniqueness lies in the fact that it was founded as a social club to promote friendships throughout the community. Visitors are welcome but must be a guest of a member. If you are interested in playing or need more information, please email the club.</p>
      <section class="about-contact" aria-labelledby="about-contact-heading"><h2 id="about-contact-heading">Visit &amp; contact</h2>
      <address>Chinese American Bridge Club<br>c/o Masonic Brotherhood Center<br>855 Brotherhood Way<br>San Francisco, CA 94132</address>
      <dl><div><dt>Contact</dt><dd>Sue Papilion<br><a href="mailto:Suepapilion@icloud.com">Suepapilion@icloud.com</a></dd></div>
      <div><dt>Director</dt><dd>Art Quey</dd></div></dl></section>
      <details class="version-panel" aria-labelledby="version-heading"><summary id="version-heading">Website version</summary><div class="version-content">
      <dl><div><dt>Frontend</dt><dd>${esc(FRONTEND_VERSION)}</dd></div>
      <div><dt>Backend</dt><dd data-backend-version>Checking…</dd></div>
      <div><dt>Expected backend</dt><dd>${esc(EXPECTED_BACKEND_VERSION)}</dd></div>
      <div><dt>Backend started</dt><dd data-backend-started>Checking…</dd></div></dl>
      <p class="version-status" data-version-status role="status">Checking the running backend.</p></div></details>
      <details class="version-panel changes-panel" aria-labelledby="changes-heading"><summary id="changes-heading">Recent changes</summary><div class="version-content">
      <p class="changes-note">Website updates, newest first. Dates refer to code changes, not installation dates.</p>
      <ul class="change-list">${WEBSITE_CHANGES.map(([date, summary]) => `<li><time datetime="${esc(date)}">${esc(date)}</time><span>${esc(summary)}</span></li>`).join("")}</ul>
      </div></details>
      <div class="small-note">The homepage currently uses illustrative photographs, not photographs of the club’s venue.</div></main>`;
    void loadBackendVersion(app.querySelector(".version-panel"));
    if (state.user) void loadViewWildcards();
  }
  async function loadBackendVersion(panel) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const show = (version, started, message) => {
      if (!panel.isConnected) return;
      panel.querySelector("[data-backend-version]").textContent = version;
      panel.querySelector("[data-backend-started]").textContent = started;
      panel.querySelector("[data-version-status]").textContent = message;
    };
    try {
      const response = await fetch(`${window.CABC_API || ""}/api/version`, { cache: "no-store", signal: controller.signal });
      if (!response.ok) {
        show("Not reported", "Not reported", [401, 404].includes(response.status) ?
          "The backend did not report a version. It may be an older release." : "The backend version is unavailable.");
        return;
      }
      const data = await response.json();
      if (typeof data.version !== "string" || !/^[A-Za-z0-9.+_-]{1,80}$/.test(data.version)) {
        show("Not reported", "Not reported", "The backend did not report a valid version.");
        return;
      }
      const started = typeof data.startedAt === "string" && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(data.startedAt) &&
        Number.isFinite(Date.parse(data.startedAt)) ? data.startedAt : "Not reported";
      show(data.version, started, data.version === EXPECTED_BACKEND_VERSION ?
        "Backend matches the version expected by this frontend." :
        "The running backend differs from the version expected by this frontend. Check uploaded backend files, the running worker and cached browser assets.");
    } catch {
      show("Unavailable", "Not reported", "Unable to check the backend version. The frontend version is shown above.");
    } finally { clearTimeout(timeout); }
  }
  function renderEmailOptOut(token) {
    document.title = "Stop email notifications | Chinese American Bridge Club";
    const valid = /^[a-f0-9]{64}$/.test(token);
    app.innerHTML = header(button("Home", "home", "quiet")) + `<main class="simple-page"><h1>Stop email notifications?</h1>
      ${valid ? `<p>This stops registration and cancellation emails for the account associated with this link. It does not change any game registrations.</p>
      <form id="email-opt-out-form" data-token="${token}"><p class="form-error" role="alert"></p><button type="submit" class="primary">Stop emails</button></form><p>You can turn emails back on in Email notifications after signing in.</p>`
      : '<p>This email link is invalid. Sign in to change Email notifications instead.</p>'}</main>`;
  }
  function renderLogin() {
    document.title = "Login | Chinese American Bridge Club";
    app.innerHTML = header(button("Home", "home", "quiet") + button("Help", "help", "quiet")) + `
      <main class="login-layout"><div class="login-photo" role="img" aria-label="Illustrative green felt card table"></div>
      <section class="login-panel"><p class="eyebrow">Members & administrators</p><h1>Welcome back.</h1><p class="muted">Sign in to find your next game and partner.</p>
      ${state.loginNotice ? `<p class="login-notice" role="status">${esc(state.loginNotice)}</p>` : ""}
      <form id="login-form"><label>Email<input name="email" type="email" autocomplete="username" required maxlength="180"></label>
      <label>Password<input name="password" type="password" autocomplete="current-password" required maxlength="128"></label>
      <label class="remember-device"><input name="rememberDevice" type="checkbox" value="true" aria-labelledby="remember-label" aria-describedby="remember-help"${state.config?.rememberDevice ? "" : " disabled"}><span class="remember-device-copy"><span id="remember-label">Remember this device for 30 days</span><span class="small-note" id="remember-help">Use only on a personal device.</span></span></label>
      <p class="form-error" role="alert"></p><button class="primary wide" type="submit">Login</button></form>
      <p class="small-note">Need an account or a password reset? Contact your club administrator.</p>
      <div id="preview-access"></div>${installHelp()}</section></main>`;
    state.loginNotice = null;
    showPreview();
  }
  async function showPreview() {
    const container = document.querySelector("#preview-access");
    if (!container) return;
    try {
      if (!state.config) state.config = await api("/config");
      if (container.isConnected) {
        const remember = document.querySelector('#login-form [name="rememberDevice"]');
        if (remember) remember.disabled = state.config.rememberDevice !== true;
        const help = document.querySelector("#remember-help");
        if (help && !state.config.rememberDevice)
          help.textContent = state.config.preview ? "Remembered sign-in is available on the live club site, not shared preview accounts." : "Remembered sign-in requires the updated server.";
      }
      if (state.config.preview && container.isConnected) container.innerHTML = `<div class="preview-access"><p>Private preview · sample members & dates</p><div>${button("Try member view", "preview-member", "text-button")}${button("Try administrator view", "preview-admin", "text-button")}</div></div>`;
    } catch { if (container.isConnected) container.innerHTML = '<p class="form-error" role="alert">The service is unavailable. Please try again later.</p>'; }
  }
  function calendarShell() {
    return header(`<span class="identity">${esc(state.user.name)}</span>${viewControl()}${button("Log out", "logout", "quiet")}`, false, "calendar-header") +
      `<main class="calendar-page"><div class="calendar-heading"${state.showWildcard !== null ? " hidden" : ""}><div><p class="eyebrow">Members’ calendar</p><h1>Playing dates</h1></div>
      <div class="admin-actions">${button("Help", "help", "quiet")}${button("Export my games", "export-games", "quiet")}${state.user.role === "admin" ? button("+ Add date", "add-date", "primary") : ""}</div></div>
      ${state.config?.preview ? '<p class="preview-line">Private preview · fictional members and sample dates</p>' : ""}
      ${state.user.role === "admin" ? '<div id="acting-controls"></div><div id="acting-status"></div>' : ""}
      <div id="calendar-content" aria-busy="true"><div class="loading-surface">Loading the calendar…</div></div>${installHelp()}</main>`;
  }
  async function renderCalendar() {
    document.title = "Playing dates | Chinese American Bridge Club";
    app.innerHTML = calendarShell();
    await loadCalendar();
  }
  async function loadCalendar() {
    const generation = ++state.generation;
    const container = document.querySelector("#calendar-content");
    if (!container) return;
    container.setAttribute("aria-busy", "true");
    try {
      if (!state.config) state.config = await api("/config");
      const response = await api(`/calendar${state.month ? `?month=${state.month}` : ""}`);
      if (generation !== state.generation || !container.isConnected) return;
      state.calendar = response;
      state.user = response.user;
      state.month = response.month;
      state.config.today = response.today;
      if (!response.games.some(g => g.date === state.selected))
        state.selected = response.games.find(g => g.date >= response.today)?.date || response.games[0]?.date || null;
      drawCalendar();
    } catch (error) {
      if (container.isConnected) container.innerHTML = `<div class="loading-surface"><p role="alert">${esc(error.message)}</p>${button("Try again", "retry", "quiet")}</div>`;
    } finally { if (container.isConnected) container.setAttribute("aria-busy", "false"); }
  }
  const GAME_TYPE_LABELS = { "club-game": "Club Game", "club-championship": "Club Championship", "club-appreciation": "Club Appreciation", charity: "Charity", stac: "STaC", "royal-stac": "Royal STaC", "club-membership": "Club Membership Game", "junior-fund": "Junior Fund", "educational-foundation": "Educational Foundation", "grass-roots-fund": "Grass Roots FUNd", "international-fund": "International Fund", "inter-club-championship": "Inter-Club Championship", "unit-championship": "Unit Championship", "acbl-wide": "ACBL-wide Game" };
  // Plain club games stay unlabelled; every other ACBL game type is named, for pairs and teams alike.
  const typeName = game => game.acbl_game_type && game.acbl_game_type !== "club-game" ? GAME_TYPE_LABELS[game.acbl_game_type] || "" : "";
  const eventLine = game => [(game.event_type || game.eventType) === "teams" ? "Team event" : "", typeName(game)].filter(Boolean).join(" · ");
  const typeTag = game => eventLine(game) ? `<span class="event-type">${esc(eventLine(game))}</span>` : "";
  const gameTypeSelect = (selected, label = "ACBL game type") => `<select name="gameType" aria-label="${label}">${Object.entries(GAME_TYPE_LABELS).map(([value, text]) => `<option value="${value}"${value === selected ? " selected" : ""}>${text}</option>`).join("")}</select>`;
  function gameCount(game, pairs) {
    if (game.event_type !== "teams") return `${pairs} ${pairs === 1 ? "pair" : "pairs"}`;
    const count = (state.calendar.teams || []).filter(team => team.game_id === game.id).length;
    return `${count} ${count === 1 ? "team" : "teams"}`;
  }
  function drawCalendar() {
    const { games, entries, today } = state.calendar;
    if (state.showWildcard === "types" && state.user.role !== "admin") state.showWildcard = null;
    if (state.showWildcard && typeof state.showWildcard !== "string" && !wildcardById(state.showWildcard)) state.showWildcard = null;
    // The page heading and its Help, Export and Add date buttons belong to the plain Calendar view only.
    const heading = document.querySelector(".calendar-heading");
    if (heading) heading.hidden = state.showWildcard !== null;
    drawActingControls(); drawViewBar();
    if (state.showWildcard) {
      if (twoPaneView()) { drawTwoPane(); return; }
      document.querySelector("#calendar-content").innerHTML = `<section class="dance-card schedule-pane" aria-label="Schedule" tabindex="-1">${danceCard()}</section>`;
      return;
    }
    if (!state.calendar.months.length) {
      document.querySelector("#calendar-content").innerHTML = `<section class="no-games"><p class="eyebrow">Members’ calendar</p><h2>No upcoming games</h2><p>There are no games scheduled for today or later.</p><p class="muted">${state.user.role === "admin" ? "Use Add date to schedule the next game." : "Please check back when the club adds more playing dates."}</p></section>`;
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
  // Open Dates is two panes: the dates still to register, and the chosen date's dance card beside it (a second screen on phones).
  function returnToOpenList() {
    if (!twoPaneView() || state.openReturnY == null) return;
    const y = state.openReturnY; state.openReturnY = null;
    window.scrollTo({ top: y, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  // Views that list dates on the left and show the chosen date's dance card (or, for Game Types, its edit form) on the right.
  const twoPaneView = () => ["open", "own", "types"].includes(state.showWildcard) || ["standby", "director"].includes(wildcardById(state.showWildcard)?.type);
  function drawTwoPane() {
    const open = state.showWildcard !== "types";
    const label = state.showWildcard === "open" ? "Dates to register" : state.showWildcard === "types" ? "Games by ACBL type" : "Schedule";
    const game = state.openDetail && state.calendar.games.find(g => g.date === state.openDetail);
    if (!game || (state.inlineEdit && state.inlineEdit.date !== state.openDetail)) state.inlineEdit = null;
    if (!game) state.openDetail = null;
    else state.selected = game.date;
    const detail = game ? (open ? gameCard() : state.inlineEdit?.date === game.date ? state.inlineEdit.html : '<p class="muted" role="status">Loading the game…</p>') : '<p class="muted">Select a date to see its dance card and register.</p>';
    document.querySelector("#calendar-content").innerHTML = `<div class="calendar-layout open-layout${game ? " has-detail" : ""}"><section class="dance-card schedule-pane open-list" aria-label="${label}" tabindex="-1">${state.showWildcard === "open" ? openDatesPanel() : state.showWildcard === "types" ? gameTypesPanel() : danceCard()}</section><aside class="dance-card open-detail" aria-label="Dance card" tabindex="-1">${detail}</aside></div>`;
  }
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
    const wildcard = wildcardById(state.showWildcard);
    if (!wildcard) { state.showWildcard = null; return null; }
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
      ${items.length ? scheduleTables(items, paned ? "pane-select" : "wildcard-jump", title, g => `${eventLine(g) ? `<span>${esc(eventLine(g))}</span>` : ""}<span class="jump-members">${g.members.map(esc).join(", ")}</span>`, paned ? state.openDetail : null) : '<p class="empty-copy">No upcoming assignments.</p>'}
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
    return `${heading}${picker}${items.length ? scheduleTables(items, "pane-select", "Dates to register", g => `<span>${esc(eventLine(g) || "Pairs")}</span><span class="jump-members">Not registered yet</span>`, state.openDetail) : '<p class="empty-copy">You are registered for every upcoming date.</p>'}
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
    return `${heading}${items.length ? scheduleTables(items, "pane-select", "Games by ACBL type", detail, state.openDetail) : '<p class="empty-copy">No upcoming games of this type.</p>'}
      <p class="small-note">Select a date to edit its game, including its ACBL game type.</p>`;
  }
  // Printable dance card: every upcoming date of a year, one line each, in two columns.
  const DANCECARD = { maxPt: 14, minPt: 9, lineHeight: 1.6, monthGap: 0.6, usablePt: 650 };
  // Splits a year's dates over as few pages as keep the font readable, and returns the largest font that fits.
  // `textOf` (the printed text lines of one date) is given only for sheets whose lines may wrap: the font and page split then allow for the extra lines.
  function planDancecard(items, textOf = null) {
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
  const wildcardScheduleTitle = wildcard => ({ standby: "Standby Schedule", unavailable: "Dates marked Unavailable", guest: "Guest Schedule", director: "Director Schedule" }[wildcard.type] || wildcard.name);
  // Without a wildcard: the signed-in (or selected) member's own card. With one: who is on that wildcard on each date.
  function dancecardPrintHtml(wildcardCard = null, typeFilter = null) {
    const member = schedulingMember();
    if (!Array.isArray(state.calendar?.upcomingGames) || !Array.isArray(state.calendar?.memberAssignments)) return "";
    const own = new Map(state.calendar.memberAssignments.filter(row => row.memberId === member.id).map(row => [row.gameId, row]));
    const named = new Map();
    for (const row of wildcardCard?.schedule || []) { if (!named.has(row.gameId)) named.set(row.gameId, []); named.get(row.gameId).push(row.memberName); }
    const heading = wildcardCard ? wildcardScheduleTitle(wildcardCard) : typeFilter ? (typeFilter === "all" ? "All games" : `${GAME_TYPE_LABELS[typeFilter]} games`) : "Dancecard";
    const years = new Map();
    for (const game of state.calendar.upcomingGames.filter(game => game.date >= state.calendar.today && (!typeFilter || typeFilter === "all" || (game.acbl_game_type || "club-game") === typeFilter))) {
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
        return `<section class="dc-page" data-size="${size}"><h1 class="dc-title">${esc(heading)} for ${year}${index ? " (continued)" : ""}</h1><ul class="dc-rows${typeFilter ? " dc-wrap" : ""}">${rows}</ul></section>`;
      }).join("");
    }).join("");
  }
  function printDancecard(wildcardCard = null, typeFilter = null) {
    document.querySelector(".dancecard-print")?.remove();
    const sheet = document.createElement("div");
    sheet.className = "dancecard-print"; sheet.innerHTML = dancecardPrintHtml(wildcardCard, typeFilter);
    // The page policy blocks inline style attributes, so the fitted font size is applied through the style object.
    for (const page of sheet.querySelectorAll(".dc-page")) page.style.setProperty("--dc-size", `${page.dataset.size}pt`);
    document.body.append(sheet); document.body.classList.add("printing-dancecard");
    addEventListener("afterprint", () => { document.body.classList.remove("printing-dancecard"); sheet.remove(); }, { once: true });
    print();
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
    return `${heading}${items.length ? scheduleTables(items, "pane-select", "Your schedule", g => `<span>${g.eventType === "teams" ? `${esc(eventLine(g))} · ${g.teamId ? "Team formed" : "Not yet in a team"}` : esc(typeName(g) || "Pairs")}</span><span class="jump-members">${esc(status(g))}</span>`, state.openDetail) : '<p class="empty-copy">No assignments for today or later.</p>'}
      <p class="small-note">Select a date to see its dance card and register or change it.</p>`;
  }
  function danceCard() {
    if (state.showWildcard === "own") return ownDatesPanel();
    if (state.showWildcard === "open") return openDatesPanel();
    if (state.showWildcard === "types") return gameTypesPanel();
    if (state.showWildcard) {
      const panel = wildcardPanel();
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
    const name = id => members.find(m => m.id === id)?.name || "Member";
    const available = members.filter(m => m.active !== 0 && m.id !== schedulingMember().id &&
      (state.user.role === "admin" || partnerWildcardType(m.id) !== "director") &&
      (wildcardById(m.id) || !list.find(e => e.member_id === m.id)?.partner_id));
    const closed = game.date < today;
    const acting = actingForMember(), subject = esc(schedulingMember().name);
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
          : `<div class="your-registration"><p class="eyebrow">${acting ? `${subject}’s partnership` : "Your partnership"}</p><strong>${esc(name(own.partner_id))}</strong><p>Both players are registered.</p>${cancel}</div>`;
    } else registration = `<form id="register-form" data-game="${game.id}"><label>${acting ? `${subject}: ${own ? "add a partner" : "join this game"}` : own ? "You’re registered. Add a partner?" : "Join this game"}<select name="partner" aria-label="Choose a partner">
      <option value="">${own ? "Choose an available member" : acting ? "Looking for a partner" : "I’m looking for a partner"}</option>${available.map(m => `<option value="${m.id}"${state.partnerPrefill?.date === game.date && state.partnerPrefill.memberId === m.id ? " selected" : ""}>${esc(m.name)}</option>`).join("")}
      </select></label><p class="small-note">Choosing a partner registers both players.${wildcardList().length ? " Hyphenated names such as -Guest- are shared placeholders." : ""}${state.user.role === "admin" && available.some(m => partnerWildcardType(m.id) === "director") ? " Choose -Director- to assign directing duty instead." : ""}</p><p class="form-error" role="alert"></p><button type="submit" class="primary wide">${acting ? `Register for ${subject}` : own ? "Register partnership" : "Register"}</button></form>${own ? button(cancelLabel, "cancel", "text-button danger") : ""}`;
    return `<div class="dance-date-header"><div class="selected-date-number" aria-hidden="true"><span>${dateLabel(game.date,{month:"short"})}</span><strong>${Number(game.date.slice(-2))}</strong></div><div><p class="eyebrow">Dance card</p><h2>${esc(game.name || dateLabel(game.date, { weekday: "long", month: "long", day: "numeric" }))}</h2>${game.name ? `<p class="muted game-date-label">${dateLabel(game.date, { weekday: "long", month: "long", day: "numeric" })}</p>` : ""}<p class="muted">${timeLabel(game.time)} · Pacific time</p>${state.user.role === "admin" && !closed ? `<div class="game-admin-actions">${button("Edit game", "edit-game", "text-button")}${button("Delete game", "delete-game", "text-button danger")}</div>` : ""}</div></div>
      ${game.event_type === "teams" ? '<p class="team-intro"><strong>Team event</strong> · Register as a pair, then join another pair to make a team of four.</p>' : ""}${typeName(game) ? `<p class="team-intro"><strong>${esc(typeName(game))}</strong></p>` : ""}
      <div class="registration-area">${registration}</div>${game.event_type === "teams" ? teamCard(game, own, pairs, name, closed) : `<div class="pair-heading"><h3>Registered pairs</h3><span>${pairs.length} ${pairs.length === 1 ? "pair" : "pairs"}</span></div>
      ${pairs.length ? `<ol class="pairs">${pairs.map(e => `<li>${esc(e.name)} + ${esc(name(e.partner_id))}</li>`).join("")}</ol>` : '<p class="empty-copy">No pairs yet. There’s a place for you.</p>'}`}
      ${singles.length ? `<div class="waiting"><h3>Looking for a partner</h3>${singles.map(e => `<p>${esc(e.name)}${e.member_id === schedulingMember().id ? acting ? " (selected member)" : " (you)" : ""}</p>`).join("")}</div>` : ""}
      ${directors.length ? `<div class="waiting"><h3>${directors.length === 1 ? "Director" : "Directors"}</h3>${directors.map(e => `<p>${esc(e.name)}${e.member_id === schedulingMember().id ? acting ? " (selected member)" : " (you)" : ""}</p>`).join("")}</div>` : ""}
      ${standbyMembers.length ? `<div class="waiting"><h3>Standby</h3>${standbyMembers.map(e => `<p>${esc(e.name)}${e.member_id === schedulingMember().id ? acting ? " (selected member)" : " (you)" : ""}</p>`).join("")}</div>` : ""}
      ${unavailableMembers.length ? `<div class="waiting"><h3>Unavailable</h3>${unavailableMembers.map(e => `<p>${esc(e.name)}${e.member_id === schedulingMember().id ? acting ? " (selected member)" : " (you)" : ""}</p>`).join("")}</div>` : ""}`;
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
      ${teams.length ? `<ol class="team-list">${teams.map((team, index) => `<li class="team-item ${team.id === mine?.id ? "own-team" : ""}"><div class="team-label">Team ${index + 1}${team.id === mine?.id ? `<span>${actingForMember() ? "Selected member’s team" : "Your team"}</span>` : ""}</div>${pairs.filter(pair => team.memberIds.includes(pair.member_id)).map(pair => `<p>${esc(label(pair))}</p>`).join("")}</li>`).join("")}</ol>` : '<p class="empty-copy">No complete teams yet.</p>'}
      <div class="pair-heading"><h3>Pairs seeking teammates</h3><span>${waiting.length}</span></div>
      ${waiting.length ? `<ol class="pairs">${waiting.map(pair => `<li>${esc(label(pair))}</li>`).join("")}</ol>` : '<p class="empty-copy">No pairs waiting for teammates.</p>'}`;
  }
  async function chooseDeactivation() {
    const userId = state.user?.id;
    const result = await api("/members/manage");
    if (state.user?.id !== userId) return;
    const admins = result.members.filter(member => member.active && member.role === "admin").length;
    openDialog("Deactivate a member", `<p>Select an account to review before making any changes. This does not delete past game records.</p>
      <form id="deactivate-select-form"><label>Member<select name="memberId" aria-label="Member to deactivate" required><option value="">Choose a member</option>${result.members.map(member => {
        const last = member.active && member.role === "admin" && admins === 1;
        const suffix = !member.active ? " (inactive)" : last ? " (last active administrator)" : member.role === "admin" ? " (administrator)" : "";
        return `<option value="${member.id}" ${!member.active || last ? "disabled" : ""}>${esc(member.name)} · ${esc(member.email)}${esc(suffix)}${member.id === userId ? " (you)" : ""}</option>`;
      }).join("")}</select></label><p class="small-note">Inactive accounts and the last active administrator cannot be selected.</p><p class="form-error" role="alert"></p><button type="submit" class="primary wide">Review deactivation</button>${button("Cancel", "close-dialog", "quiet wide")}</form>`);
    dialog.querySelector('[name="memberId"]').focus();
  }
  async function reviewDeactivation(id) {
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
  function openDialog(title, content) {
    dialog.innerHTML = `<div class="dialog-heading"><h2 id="dialog-title">${title}</h2>${button("×", "close-dialog", "close-button")}</div>${content}`;
    dialog.querySelector(".close-button").setAttribute("aria-label", "Close dialog");
    if (!dialog.open) dialog.showModal();
  }
  // `date` is given when editing straight from the Game Types list, which may show dates outside the displayed month.
  async function manageGame(mode, date = null) {
    const selected = date ? (state.calendar.upcomingGames || []).map(game => ({ id: game.gameId, date: game.date })).find(game => game.date === date)
      : state.calendar.games.find(game => game.date === state.selected);
    if (!selected || state.user.role !== "admin") return;
    const token = sessionIdentity(), generation = state.generation;
    const plan = await api(`/games/${selected.id}/manage`);
    if (sessionIdentity() !== token || state.generation !== generation || (!date && state.selected !== selected.date)) return;
    state.editFromTypes = Boolean(date);
    const game = plan.game;
    const summary = `<div class="game-summary"><p><strong>${esc(game.name || "Unnamed game")}</strong></p><p>${dateLabel(game.date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })} · ${timeLabel(game.time)} Pacific</p><p>${game.event_type === "teams" ? "Teams" : "Pairs"}${typeName(game) ? ` · ${esc(typeName(game))}` : ""} · ${plan.registrationCount} registered member${plan.registrationCount === 1 ? "" : "s"} · ${plan.teamCount} team${plan.teamCount === 1 ? "" : "s"}</p></div>`;
    const attrs = `data-game="${game.id}" data-revision="${esc(plan.revision)}"`;
    if (mode === "delete-game") {
      openDialog("Delete this game?", `${summary}<p>This permanently deletes this game and all its registrations and teams. Member accounts and other games will not change. This cannot be undone.</p><p class="small-note">Previously imported calendar files will not update automatically.</p><form id="delete-game-form" ${attrs}><p class="form-error" role="alert"></p><button type="submit" class="danger-primary wide">Delete game</button>${button("Cancel", "close-dialog", "quiet wide")}</form>`);
      dialog.querySelector('#delete-game-form [data-action="close-dialog"]').focus();
    } else {
      // Game Types edits in its detail pane; every other view keeps the dialog.
      const inline = state.showWildcard === "types" && !date;
      const form = `${summary}<form id="edit-game-form" ${attrs}><label>Game name (optional)<input name="name" value="${esc(game.name)}" maxlength="80" autocomplete="off"></label><label>Date<input name="date" type="date" value="${game.date}" min="${state.calendar.today}" required></label><label>Start time (Pacific)<input name="time" type="time" value="${game.time}" required></label><label>ACBL game type${gameTypeSelect(game.acbl_game_type || "club-game")}</label><p class="small-note">Registrations, partnerships and teams stay with this game. Pairs or Teams is fixed, but the ACBL game type can change. Let registered players know about schedule changes; imported calendar files will not update automatically.</p><p class="form-error" role="alert"></p><button type="submit" class="primary wide">Save changes</button>${button("Cancel", inline ? "edit-cancel" : "close-dialog", "quiet wide")}<p class="dialog-danger">${button("Delete game…", "delete-from-edit", "text-button danger")}</p></form>`;
      if (!inline) { openDialog("Edit game", form); return; }
      state.inlineEdit = { date: game.date, html: `${button("‹ Back to list", "edit-cancel", "back-link")}<h2>Edit game</h2>${form}` };
      drawCalendar();
      const panel = app.querySelector(".open-detail");
      panel?.querySelector('[name="name"]')?.focus({ preventScroll: true });
      if (matchMedia("(max-width: 800px)").matches) panel?.scrollIntoView({ behavior: "instant", block: "start" });
    }
  }
  async function enter(result) {
    acceptIdentity(result);
    if (location.hash === "#calendar") route(); else location.hash = "#calendar";
  }
  document.addEventListener("input", event => { if (event.target.matches("input[data-roster-search]")) drawRoster(); });
  document.addEventListener("change", event => {
    const actingSelect = event.target.closest('select[data-acting="member"]');
    if (actingSelect) {
      if (state.schedulingPending || dialog.open || document.querySelector("#calendar-content")?.getAttribute?.("aria-busy") === "true") { actingSelect.value = state.actingMemberId || ""; return; }
      state.actingMemberId = actingSelect.value ? Number(actingSelect.value) : null;
      state.generation++;
      if (location.hash === "#profile") { drawActingControls(); void loadProfile(); return; }
      drawCalendar(); return;
    }
    if (event.target.closest("input[data-roster-inactive]")) { void loadRoster(); return; }
    if (event.target.closest("select[data-open-partner]")) {
      state.openPartnerId = event.target.value ? Number(event.target.value) : null;
      if (state.showWildcard === "open") drawCalendar();
      return;
    }
    if (event.target.closest("select[data-game-type-filter]")) {
      state.gameTypeFilter = event.target.value;
      if (state.showWildcard === "types") drawCalendar();
      return;
    }
    const select = event.target.closest("select[data-view]");
    if (!select) return;
    if (document.querySelector("#calendar-content")?.getAttribute?.("aria-busy") === "true") { select.value = currentView(); return; }
    const view = select.value;
    if (view === "calendar" || view === "own" || view === "open" || view === "types" || /^w\d+$/.test(view)) {
      state.showWildcard = view === "own" || view === "open" || view === "types" ? view : view === "calendar" ? null : Number(view.slice(1));
      state.openDetail = null; state.openReturnY = null; state.inlineEdit = null;
      if (location.hash === "#calendar") drawCalendar(); else location.hash = "#calendar";
    } else if (location.hash !== `#${view}`) location.hash = `#${view}`;
  });
  // The club logo is the "home" convention: signed in, it drops every temporary choice and returns to the plain Calendar.
  function resetToDefault() {
    if (state.schedulingPending) return;
    if (!state.user) { if (location.hash === "#home" || !location.hash) route(); else location.hash = "#home"; return; }
    state.showWildcard = null; state.selected = null; state.month = null; state.actingMemberId = null;
    state.partnerPrefill = null; state.openPartnerId = null; state.openDetail = null; state.inlineEdit = null; state.gameTypeFilter = "all"; state.calendar = null; state.roster = null; state.rosterSelected = null; state.rosterCalendar = null;
    if (location.hash === "#calendar") route(); else location.hash = "#calendar";
  }
  const clubLogo = document.querySelector(".floating-club-logo");
  if (typeof clubLogo?.addEventListener === "function") {
    clubLogo.addEventListener("click", resetToDefault);
    clubLogo.addEventListener("keydown", event => { if (event.key === "Enter") resetToDefault(); });
  }
  document.addEventListener("click", async (event) => {
    if (state.schedulingPending) { event.preventDefault(); return; }
    const date = event.target.closest("[data-date]");
    if (date) {
      if (document.querySelector("#calendar-content")?.getAttribute?.("aria-busy") === "true") return;
      state.selected = date.dataset.date; state.partnerPrefill = null; drawCalendar();
      if (matchMedia("(max-width: 800px)").matches) {
        const panel = app.querySelector(".dance-card");
        panel.focus({ preventScroll: true });
        panel.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
      } else app.querySelector(`.calendar-grid [data-date="${state.selected}"]`).focus({ preventScroll: true });
      return;
    }
    const control = event.target.closest("[data-action]");
    if (!control || control.disabled) return;
    const action = control.dataset.action;
    try {
      if (["home", "about", "help", "login", "documents", "calendar", "profile", "roster"].includes(action)) { location.hash = `#${action}`; return; }
      if (action === "documents-back") { route(); return; }
      if (action === "documents-retry") { await loadDocuments(); return; }
      if (["upload-document", "edit-document", "delete-document"].includes(action)) {
        if (state.user?.role !== "admin") return;
        const row = state.documents?.find(document => document.id === Number(control.dataset.document));
        if (action !== "upload-document" && !row) return;
        if (action === "delete-document") {
          openDialog("Delete document?", `<p><strong>${esc(row.title)}</strong></p><p>This removes the document from the site for everyone. It cannot remove copies already downloaded or retained in backups.</p>
            <form id="delete-document-form" data-document="${row.id}" data-revision="${row.revision}"><p class="form-error" role="alert"></p><button type="submit" class="danger-primary wide">Yes, delete document</button>${button("Cancel", "close-dialog", "quiet wide")}</form>`);
          dialog.querySelector('[data-action="close-dialog"].wide').focus();
        } else editDocument(row);
        return;
      }
      if (["open-document", "download-document"].includes(action)) {
        const row = state.documents?.find(document => document.id === Number(control.dataset.document));
        if (!row) return;
        control.disabled = true;
        try {
          if (action === "open-document") await openDocument(row);
          else await downloadDocument(row);
        }
        finally { if (control.isConnected) control.disabled = false; }
        return;
      }
      if (action === "install-app") {
        openDialog("Add CABC to your iPhone", `<ol class="install-steps"><li>Open the club website in <strong>Safari</strong> on your iPhone.</li><li>Open <strong>Share</strong>, then choose <strong>Add to Home Screen</strong>. You may need to scroll through the actions.</li><li>If offered, turn on <strong>Open as Web App</strong>, then tap <strong>Add</strong>.</li></ol><p class="small-note">Use the new CABC Calendar icon to open the calendar. Sign in when asked. An internet connection is required; registrations are never queued offline. A fresh launch may require signing in again.</p>${button("Done", "close-dialog", "primary wide")}`);
        return;
      }
      if (action === "close-dialog") {
        if (dialog.dataset.passwordPending === "true" || dialog.dataset.memberPending === "true" || dialog.dataset.gamePending === "true" || state.schedulingPending) return;
        dialog.close(); return;
      }
      if (action.startsWith("preview-")) {
        control.disabled = true; await enter(await api("/preview", "POST", { role: action === "preview-admin" ? "admin" : "member" })); return;
      }
      if (action === "logout") {
        await api("/logout", "POST", {});
        clearIdentity(); location.hash = "#login";
        return;
      }
      if (action === "export-games") {
        const token = sessionIdentity();
        if (!token) return;
        control.disabled = true; control.textContent = "Exporting…";
        try {
          const file = await api("/calendar/export.ics", "GET", undefined, "blob");
          if (sessionIdentity() !== token) return; // Do not download after a logout/account change.
          const url = URL.createObjectURL(file);
          const link = document.createElement("a");
          link.href = url; link.download = "cabc-my-games.ics";
          document.body.append(link); link.click(); link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 60000);
          toast("Calendar file downloaded. Imported games will not update automatically.");
        } finally { control.textContent = "Export my games"; }
        return;
      }
      if (action === "print-roster") { document.body.classList.remove("printing-dancecard"); window.print(); return; }
      if (action === "print-dancecard") { printDancecard(state.showWildcard ? wildcardById(state.showWildcard) : null, state.showWildcard === "types" ? (Object.hasOwn(GAME_TYPE_LABELS, state.gameTypeFilter) ? state.gameTypeFilter : "all") : null); return; }
      if (["previous", "next", "today", "retry"].includes(action)) {
        if (action === "today") { state.month = null; state.selected = null; }
        if (action === "previous" || action === "next") {
          const months = state.calendar.months;
          const index = months.indexOf(state.month) + (action === "next" ? 1 : -1);
          if (!months[index]) return;
          state.month = months[index]; state.selected = null;
        }
        await loadCalendar(); return;
      }
      if (action === "add-date") openDialog("Add a playing date", `<form id="date-form"><label>Game name (optional)<input name="name" maxlength="80" autocomplete="off" placeholder="For example, Monday Duplicate"></label><label>Event type<select name="eventType" aria-label="Event type"><option value="pairs">Pairs</option><option value="teams">Teams (two pairs)</option></select></label><label>ACBL game type${gameTypeSelect("club-game")}</label><label>Date<input name="date" type="date" min="${state.config.today}" value="${defaultGameDate()}" required></label><label>Start time (Pacific)<input name="time" type="time" value="11:30" required></label><p class="small-note">Pairs or Teams is fixed when the date is created; the ACBL game type can be changed later.</p><p class="form-error" role="alert"></p><button type="submit" class="primary wide">Add date</button></form>`);
      if (action === "delete-from-edit") {
        // Hand over to the usual confirmation: same game, same place to return to afterwards.
        if (dialog.dataset.gamePending === "true") return;
        const date = dialog.querySelector('#edit-game-form [name="date"]')?.defaultValue;
        control.disabled = true;
        try { await manageGame("delete-game", state.editFromTypes ? date : null); } finally { if (control.isConnected) control.disabled = false; }
        return;
      }
      if (action === "edit-game" || action === "delete-game") {
        control.disabled = true;
        try { await manageGame(action); } finally { if (control.isConnected) control.disabled = false; }
      }
      if (action === "add-member") openDialog("Add a member", `<form id="member-form"><label>Full name<input name="name" required minlength="2" maxlength="80" autocomplete="off"></label><label>Email<input name="email" type="email" required maxlength="180" autocomplete="off"></label><label>Initial password<input name="password" type="password" required minlength="12" maxlength="128" autocomplete="new-password"></label><p class="small-note">Use at least 12 characters. Share the credentials privately with the member.</p><p class="form-error" role="alert"></p><button type="submit" class="primary wide">Create member</button></form>`);
      if (action === "deactivate-member") { control.disabled = true; await chooseDeactivation(); }
      if (action === "acting-reset") {
        if (state.schedulingPending || dialog.open || document.querySelector("#calendar-content")?.getAttribute?.("aria-busy") === "true") return;
        state.actingMemberId = null;
        state.generation++; drawCalendar(); return;
      }
      if (action === "roster-select") {
        state.rosterSelected = control.dataset.key;
        drawRoster();
        const box = document.querySelector("#roster-detail");
        box?.focus({ preventScroll: true });
        if (matchMedia("(max-width: 800px)").matches) box?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
        const identity = sessionIdentity(), key = state.rosterSelected;
        if (!state.rosterCalendar) {
          try {
            const calendar = await api("/calendar");
            if (sessionIdentity() === identity) { state.rosterCalendar = calendar; if (state.rosterSelected === key) drawRosterDetail(); }
          } catch { /* the count is optional */ }
        }
        return;
      }
      if (action === "roster-act-for" || action === "roster-edit-details") {
        const member = state.roster?.members.find(m => rosterKey(m) === state.rosterSelected);
        if (state.user.role !== "admin" || !member || member.id == null || state.schedulingPending) return;
        state.actingMemberId = member.id; state.generation++;
        if (action === "roster-act-for") { state.showWildcard = null; state.selected = null; state.openDetail = null; state.calendar = null; }
        location.hash = action === "roster-act-for" ? "#calendar" : "#profile";
        return;
      }
      if (action === "find-dates-together") {
        const member = state.roster?.members.find(m => rosterKey(m) === state.rosterSelected);
        if (!member || member.id == null) return;
        state.openPartnerId = member.id; state.showWildcard = "open"; state.openDetail = null; state.inlineEdit = null; state.partnerPrefill = null;
        location.hash = "#calendar";
        return;
      }
      if (action === "edit-cancel") { state.inlineEdit = state.openDetail = null; drawCalendar(); return; }
      if (action === "pane-select" || action === "pane-select") {
        const jump = control.dataset.jump;
        state.partnerPrefill = state.showWildcard === "open" && state.openPartnerId ? { date: jump, memberId: state.openPartnerId } : null;
        state.openDetail = jump; state.selected = jump; state.inlineEdit = null;
        // On phones, remember the place in the list so registering returns to it.
        if (matchMedia("(max-width: 800px)").matches) state.openReturnY = window.scrollY;
        if (state.calendar.games.some(g => g.date === jump)) drawCalendar();
        else { state.month = jump.slice(0, 7); await loadCalendar(); }
        if (state.showWildcard === "types") {
          if (state.user?.role !== "admin") return;
          await manageGame("edit-game");
          return;
        }
        const panel = app.querySelector(".open-detail");
        panel?.focus({ preventScroll: true });
        if (matchMedia("(max-width: 800px)").matches) panel?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
        return;
      }
      if (action === "wildcard-jump" || action === "own-date-jump") {
        const jump = control.dataset.jump;
        // From Open Dates with a possible partner chosen, the registration pane opens with that partner selected.
        state.partnerPrefill = state.showWildcard === "open" && state.openPartnerId ? { date: jump, memberId: state.openPartnerId } : null;
        state.showWildcard = null;
        state.month = jump.slice(0, 7); state.selected = jump;
        await loadCalendar();
        if (matchMedia("(max-width: 800px)").matches) {
          const panel = app.querySelector(".dance-card");
          panel.focus({ preventScroll: true });
          panel.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
        } else app.querySelector(`.calendar-grid [data-date="${state.selected}"]`).focus({ preventScroll: true });
        return;
      }
      if (action === "cancel") {
        const game = state.calendar.games.find(g => g.date === state.selected);
        const own = state.calendar.entries.find(e => e.game_id === game.id && e.member_id === schedulingMember().id);
        const teamed = (state.calendar.teams || []).some(team => team.game_id === game.id && team.memberIds.includes(schedulingMember().id));
        const partnerNote = own?.partner_id && !partnerWildcardType(own.partner_id) ? " The partner will remain registered and be listed as looking for a partner." : "";
        openDialog(actingForMember() ? `Cancel registration for ${esc(schedulingMember().name)}?` : "Cancel your registration?", `<p>${actingForMember() ? esc(schedulingMember().name) : "You"} will be removed from the game on ${dateLabel(game.date)}.${partnerNote}${teamed ? " The team will dissolve. The other pair will stay registered together and become available for another team." : ""}</p><form id="cancel-form" data-game="${game.id}"><p class="form-error" role="alert"></p><button type="submit" class="primary wide">${actingForMember() ? "Yes, cancel this registration" : "Yes, cancel my registration"}</button>${button("Keep registration", "close-dialog", "quiet wide")}</form>`);
        dialog.querySelector('[data-action="close-dialog"].wide').focus();
      }
      if (action === "leave-team") {
        const game = state.calendar.games.find(g => g.date === state.selected);
        const team = state.calendar.teams.find(t => t.game_id === game.id && t.memberIds.includes(schedulingMember().id));
        if (!team) return;
        openDialog(actingForMember() ? `Dissolve ${esc(schedulingMember().name)}’s team?` : "Leave your team?", `<p>This dissolves the team. Both pairs will remain registered and become available to form new teams.</p><form id="leave-team-form" data-game="${game.id}" data-team="${esc(team.id)}"><p class="form-error" role="alert"></p><button type="submit" class="primary wide">Yes, leave team</button>${button("Keep team", "close-dialog", "quiet wide")}</form>`);
        dialog.querySelector('[data-action="close-dialog"].wide').focus();
      }
    } catch (error) { toast(error.message); }
    finally { if (control.isConnected) control.disabled = false; }
  });
  document.addEventListener("submit", async (event) => {
    event.preventDefault(); const form = event.target, submit = form.querySelector('[type="submit"]');
    if (!submit || submit.disabled) return;
    if (state.schedulingPending) return;
    const fields = Object.fromEntries(new FormData(form)); const error = form.querySelector(".form-error");
    if (error) error.textContent = "";
    submit.disabled = true;
    const scheduling = ["register-form", "cancel-form", "team-form", "leave-team-form"].includes(form.id);
    const actingName = actingForMember() ? schedulingMember().name : null;
    if (scheduling) {
      state.schedulingPending = true;
      app.querySelectorAll('[data-acting], [data-action="acting-reset"]').forEach(control => { control.disabled = true; });
      if (dialog.open) dialog.querySelectorAll('[data-action="close-dialog"]').forEach(control => { control.disabled = true; });
    }
    try {
      if (form.id === "login-form") {
        await enter(await api("/login", "POST", {
          email: fields.email, password: fields.password, rememberDevice: fields.rememberDevice === "true"
        }));
        return;
      }
      if (form.id === "document-form" || form.id === "delete-document-form") {
        const identity = sessionIdentity();
        const rowId = Number(form.dataset.document);
        const deleting = form.id === "delete-document-form";
        const file = deleting ? null : form.querySelector('[name="file"]').files[0];
        const publishing = !deleting && fields.visibility === "members" && (!!file || form.dataset.visibility !== "members");
        if (publishing && fields.confirmPublish !== "true") throw new Error("Confirm that all active members may view and download this document.");
        if (file && (file.size > 10 * 1024 * 1024 || !/\.pdf$/i.test(file.name)))
          throw new Error("Choose a PDF file of 10 MB or smaller.");
        if (!deleting && !rowId && !file) throw new Error("Choose a PDF file.");
        const data = { title: fields.title, description: fields.description, visibility: fields.visibility,
          revision: Number(form.dataset.revision), confirmPublish: fields.confirmPublish === "true" };
        dialog.dataset.memberPending = "true";
        form.querySelectorAll("input, textarea, select").forEach(control => { control.disabled = true; });
        dialog.querySelectorAll('[data-action="close-dialog"]').forEach(control => { control.disabled = true; });
        submit.textContent = deleting ? "Deleting…" : file ? "Uploading…" : "Saving…";
        if (deleting) await api(`/documents/${rowId}`, "DELETE", { revision: Number(form.dataset.revision), confirm: true });
        else if (file) await api(rowId ? `/documents/${rowId}/file` : "/documents", rowId ? "PUT" : "POST", file, "json", false,
          { "X-Document-Metadata": encodeURIComponent(JSON.stringify({ ...data, filename: file.name })) });
        else await api(`/documents/${rowId}`, "PATCH", data);
        if (identity !== sessionIdentity()) return;
        form.reset(); dialog.close();
        await loadDocuments();
        toast(deleting ? "Document deleted." : "Document saved.");
        return;
      }
      if (form.id === "email-opt-out-form") {
        await api("/email/opt-out", "POST", { token: form.dataset.token });
        location.hash = "#email-opted-out";
        return;
      }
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
        submit.textContent = "Updating…";
        await api("/password", "POST", fields);
        form.reset();
        clearIdentity();
        state.month = null; state.selected = null; state.generation++;
        clearTimeout(toastTimer);
        document.querySelector("#toast").classList.remove("visible");
        document.querySelector("#toast").textContent = "";
        state.loginNotice = "Password changed. Please sign in with your new password.";
        location.hash = "#login";
        return;
      }
      if (form.id === "register-form") {
        if (!fields.partner && state.calendar.entries.some(e => e.game_id === Number(form.dataset.game) && e.member_id === schedulingMember().id))
          throw new Error("Choose a partner, or leave your existing registration as it is.");
        await api(`/games/${form.dataset.game}/entry`, "POST", { partnerId: fields.partner ? Number(fields.partner) : null, ...schedulingFields(form.dataset.game) });
        await loadCalendar();
        returnToOpenList();
        if (actingName) toast(`Registration saved for ${actingName}.`);
        else if (fields.partner && partnerWildcardType(Number(fields.partner)) === "guest") toast("You’re playing with a guest.");
        else if (fields.partner && partnerWildcardType(Number(fields.partner)) === "standby") toast("You’re on standby for this game.");
        else if (fields.partner && partnerWildcardType(Number(fields.partner)) === "unavailable") toast("You’re marked unavailable for this game.");
        else if (fields.partner && partnerWildcardType(Number(fields.partner)) === "director") toast("You’re assigned to direct this game.");
        else toast(fields.partner ? "Partnership registered for both players." : "You’re registered and looking for a partner.");
      }
      if (form.id === "cancel-form") { await api(`/games/${form.dataset.game}/entry`, "DELETE", schedulingFields(form.dataset.game)); dialog.close(); await loadCalendar(); returnToOpenList(); toast(actingName ? `Registration cancelled for ${actingName}.` : "Your registration has been cancelled."); }
      if (form.id === "team-form") {
        const [pairMemberId, pairPartnerId] = fields.pair.split(":").map(Number);
        await api(`/games/${form.dataset.game}/team`, "POST", { pairMemberId, pairPartnerId, ownPartnerId: Number(form.dataset.ownPartner), ...schedulingFields(form.dataset.game) });
        await loadCalendar(); toast("Team formed. All four players are registered together.");
      }
      if (form.id === "leave-team-form") {
        await api(`/games/${form.dataset.game}/team`, "DELETE", { teamId: form.dataset.team, ...schedulingFields(form.dataset.game) });
        dialog.close(); await loadCalendar(); toast("Team dissolved. Both pairs remain registered.");
      }
      if (form.id === "date-form") { const result = await api("/games", "POST", fields); dialog.close(); state.month = result.date.slice(0, 7); state.selected = result.date; await loadCalendar(); toast("Playing date added."); }
      if (form.id === "edit-game-form" || form.id === "delete-game-form") {
        dialog.dataset.gamePending = "true";
        dialog.querySelectorAll('[data-action="close-dialog"]').forEach(button => { button.disabled = true; });
        const deleting = form.id === "delete-game-form";
        submit.textContent = deleting ? "Deleting…" : "Saving…";
        const result = await api(`/games/${form.dataset.game}/manage`, deleting ? "DELETE" : "PATCH",
          { ...fields, revision: form.dataset.revision, ...(deleting ? { confirm: true } : {}) });
        const fromTypes = state.editFromTypes; state.editFromTypes = false; state.inlineEdit = null;
        if (dialog.open) dialog.close();
        // Edited from the Game Types list: stay on that list rather than jumping to the calendar.
        if (twoPaneView()) {
          // Stay in the two-pane view; the pane follows the game if its date changed.
          if (deleting) state.openDetail = state.selected = null;
          else { state.month = result.date.slice(0, 7); state.openDetail = state.selected = result.date; }
        } else if (!fromTypes) {
          state.showWildcard = null;
          if (!deleting) { state.month = result.date.slice(0, 7); state.selected = result.date; }
          else state.selected = null;
        }
        await loadCalendar();
        if (!deleting && state.showWildcard === "types") await manageGame("edit-game");
        toast(deleting ? "Game deleted, including its registrations and teams." : "Game saved. Registrations and teams have been preserved.");
      }
      if (form.id === "member-form") { await api("/members", "POST", fields); dialog.close(); await loadCalendar(); toast("Member created. Share their credentials privately."); }
      if (form.id === "deactivate-select-form") await reviewDeactivation(Number(fields.memberId));
      if (form.id === "deactivate-confirm-form") {
        dialog.dataset.memberPending = "true";
        dialog.querySelectorAll('[data-action="close-dialog"]').forEach(button => { button.disabled = true; });
        submit.textContent = "Deactivating…";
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
    } catch (err) {
      if (scheduling) {
        // Refresh stale availability after a conflict instead of leaving invalid options.
        if (dialog.open) dialog.close();
        if (state.user) await loadCalendar();
        toast(err.message);
      } else if (form.id === "deactivate-confirm-form" && state.user) {
        try { await reviewDeactivation(Number(form.dataset.member)); }
        catch (refreshError) {
          if (dialog.open) dialog.close();
          toast(refreshError.message);
          return;
        }
        const currentError = dialog.querySelector("#deactivate-confirm-form .form-error");
        if (currentError) currentError.textContent = err.message;
        else toast(err.message);
      } else if (error?.isConnected) error.textContent = err.message; else toast(err.message);
    }
    finally {
      if (form.id === "document-form" || form.id === "delete-document-form") {
        delete dialog.dataset.memberPending;
        form.querySelectorAll("input, textarea, select").forEach(control => { control.disabled = false; });
        dialog.querySelectorAll('[data-action="close-dialog"]').forEach(control => { control.disabled = false; });
        if (submit.isConnected) submit.textContent = form.id === "delete-document-form" ? "Yes, delete document" : "Save document";
      }
      if (scheduling) {
        state.schedulingPending = false;
        app.querySelectorAll('[data-acting], [data-action="acting-reset"]').forEach(control => { control.disabled = false; });
        dialog.querySelectorAll('[data-action="close-dialog"]').forEach(control => { control.disabled = false; });
      }
      if (form.id === "edit-game-form" || form.id === "delete-game-form") {
        delete dialog.dataset.gamePending;
        dialog.querySelectorAll('[data-action="close-dialog"]').forEach(button => { button.disabled = false; });
        if (submit.isConnected) submit.textContent = form.id === "delete-game-form" ? "Delete game" : "Save changes";
      }
      if (form.id === "deactivate-confirm-form") {
        delete dialog.dataset.memberPending;
        dialog.querySelectorAll('[data-action="close-dialog"]').forEach(button => { button.disabled = false; });
        if (submit.isConnected) submit.textContent = "Deactivate member";
      }
      if (form.id === "profile-password-form" && submit.isConnected) submit.textContent = form.dataset.delegated === "true" ? "Change member’s password" : "Update password";
      if (submit.isConnected) submit.disabled = false;
    }
  });
  window.addEventListener("hashchange", route);
  function refreshVisibleCalendar() {
    if (location.hash === "#documents") { refreshVisibleDocuments(); return; }
    if (!document.hidden && state.user && location.hash === "#calendar" &&
        !dialog.open && !state.schedulingPending) loadCalendar();
  }
  document.addEventListener("visibilitychange", refreshVisibleCalendar);
  window.addEventListener("online", refreshVisibleCalendar);
  window.addEventListener("pageshow", event => { if (event.persisted) refreshVisibleCalendar(); });
  function refreshVisibleDocuments() {
    if (!document.hidden && state.user && location.hash === "#documents" && !dialog.open && !documentViewOpen) void loadDocuments();
  }
  async function restoreRememberedSession() {
    const revision = authRevision;
    try {
      if (!state.config) state.config = await api("/config");
      if (!state.config.rememberDevice) return;
      const result = await api("/session", "GET", undefined, "json", true);
      if (revision !== authRevision || state.user || !result.remembered) return;
      acceptIdentity(result);
      if (["#calendar", "#documents", "#help"].includes(location.hash)) route();
      else if (!location.hash || location.hash === "#login") location.hash = "#calendar";
    } catch {
      // Missing/expired cookies and offline startup leave normal sign-in available.
      // No credential is copied into browser storage or a URL.
    }
  }
  const phoneLine = (label, value) => value ? `<div><span class="roster-label">${label}</span> ${esc(value)}</div>` : "";
  async function renderProfile() {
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
    void loadProfile();
  }
  async function loadProfile() {
    const identity = sessionIdentity(), generation = state.generation;
    const container = document.querySelector("#profile-content");
    if (!container) return;
    container.setAttribute("aria-busy", "true");
    try {
      const id = actingForMember() ? state.actingMemberId : null;
      const data = await api(`/profile${id ? `?memberId=${id}` : ""}`);
      if (sessionIdentity() !== identity || state.generation !== generation || !container.isConnected) return;
      container.innerHTML = profileSections(data);
    } catch (error) {
      if (sessionIdentity() !== identity || !container.isConnected) return;
      if (actingForMember()) {
        state.actingMemberId = null; drawActingControls();
        toast(error.message); void loadProfile(); return;
      }
      container.innerHTML = `<p class="form-error" role="alert">${esc(error.message)}</p>`;
    } finally { if (container.isConnected) container.setAttribute("aria-busy", "false"); }
  }
  function profileSections(data) {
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
    return `${other ? `<section class="acting-context" role="status" aria-label="Administrator editing"><div><strong>Editing ${name}’s profile</strong><span>Signed in as ${esc(state.user.name)}. Changes to contact details, email preferences and password are logged.</span></div></section>` : ""}
      <p class="profile-identity"><strong>${name}</strong><span>${esc(data.member.email)}</span></p>
      <section class="profile-section"><h2>Contact details</h2><p class="small-note">Optional. These details appear on the club roster, which every member can view and print.</p>${contact}</section>
      <section class="profile-section"><h2>Email notifications</h2>${email}</section>
      <section class="profile-section"><h2>Password</h2>${password}</section>`;
  }
  function renderRoster() {
    document.title = "Roster | Chinese American Bridge Club";
    app.innerHTML = header(`<span class="identity">${esc(state.user.name)}</span>${viewControl()}${button("Log out", "logout", "quiet")}`, false, "roster-header") +
      `<main class="roster-page"><div class="roster-heading"><div class="roster-title"><p class="eyebrow">Members</p><h1 class="visually-hidden">Club roster</h1><label class="roster-search"><span class="visually-hidden">Search the roster</span><input type="search" data-roster-search placeholder="Search name, email, phone or address" autocomplete="off" maxlength="80" aria-controls="roster-content"></label></div>
      <div class="roster-controls">${state.user.role === "admin" ? '<label class="remember-device"><input type="checkbox" data-roster-inactive><span>Include inactive members</span></label>' : ""}${button("Print", "print-roster", "primary")}</div></div>
      <div class="roster-layout"><div id="roster-content" aria-live="polite" aria-busy="true"><p>Loading the roster…</p></div><aside id="roster-detail" class="dance-card roster-detail" aria-label="Member details" tabindex="-1"></aside></div></main>`;
    document.querySelector("input[data-roster-search]")?.focus({ preventScroll: true });
    void loadViewWildcards();
    void loadRoster();
  }
  function drawRoster() {
    const result = state.roster, container = document.querySelector("#roster-content");
    if (!result || !container) return;
    const query = (document.querySelector("input[data-roster-search]")?.value || "").trim().toLowerCase();
    const digits = query.replace(/\D/g, "");
    const matches = member => !query || [member.name, member.email, member.address, member.homePhone, member.workPhone, member.cellPhone]
      .some(value => String(value || "").toLowerCase().includes(query)) ||
      (digits.length >= 3 && [member.homePhone, member.workPhone, member.cellPhone].some(value => String(value || "").replace(/\D/g, "").includes(digits)));
    const members = result.members.filter(matches);
    const printed = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "America/Los_Angeles" }).format(new Date(result.generatedAt));
      container.innerHTML = `<p class="roster-count">${query ? `${members.length} of ${result.members.length}` : result.members.length} ${result.members.length === 1 && !query ? "member" : "members"}${query ? ` matching “${esc(query)}”` : ""}</p>${members.length ? "" : '<p class="empty-copy">No members match that search.</p>'}
        ${members.length ? `<table class="roster-table"><thead><tr><th scope="col">Member</th><th scope="col" class="roster-more">Phone</th><th scope="col" class="roster-more">Mailing address</th></tr></thead><tbody>
        ${members.map(member => `<tr data-action="roster-select" data-key="${esc(rosterKey(member))}"${rosterKey(member) === state.rosterSelected ? ' class="selected" aria-selected="true"' : ""}><td data-label="Member"><button type="button" class="roster-name-button"><strong>${esc(member.name)}</strong></button>${member.role === "admin" ? ' <span class="roster-tag">administrator</span>' : ""}${member.active ? "" : ' <span class="roster-tag">inactive</span>'}<div class="roster-email">${esc(member.email)}</div></td>
          <td data-label="Phone" class="roster-more">${phoneLine("Home", member.homePhone)}${phoneLine("Work", member.workPhone)}${phoneLine("Cell", member.cellPhone)}</td>
          <td data-label="Address" class="roster-address roster-more">${esc(member.address)}</td></tr>`).join("")}</tbody></table>` : ""}
        <p class="roster-printed">Chinese American Bridge Club · Printed ${esc(printed)} by ${esc(result.printedBy)} · Confidential: for club business only.</p>`;
    drawRosterDetail();
  }
  const rosterKey = member => String(member.id ?? member.email);
  // Open dates both you and this member have no entry for, from the calendar data (null when the server cannot say).
  function datesInCommon(member, calendar) {
    if (!calendar || member.id == null || !Array.isArray(calendar.upcomingGames) || !Array.isArray(calendar.memberAssignments) || !Array.isArray(calendar.upcomingEntries)) return null;
    const mine = new Set(calendar.memberAssignments.filter(row => row.memberId === state.user.id).map(row => row.gameId));
    const theirs = new Set(calendar.upcomingEntries.filter(row => row.memberId === member.id).map(row => row.gameId));
    return calendar.upcomingGames.filter(game => game.date >= calendar.today && !mine.has(game.gameId) && !theirs.has(game.gameId)).length;
  }
  function drawRosterDetail() {
    const box = document.querySelector("#roster-detail");
    if (!box) return;
    const member = state.roster?.members.find(m => rosterKey(m) === state.rosterSelected);
    if (!member) { box.hidden = !state.rosterSelected && matchMedia("(max-width: 800px)").matches; box.innerHTML = '<p class="muted">Select a member to see their contact details.</p>'; return; }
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
    box.innerHTML = `<p class="eyebrow">Member</p><h2>${esc(member.name)}</h2>${member.role === "admin" ? '<span class="roster-tag">administrator</span> ' : ""}${member.active ? "" : '<span class="roster-tag">inactive</span>'}
      <div class="roster-contact-line"><a href="mailto:${esc(member.email)}">${esc(member.email)}</a></div>${phones}
      ${member.address ? `<div class="roster-contact-line roster-address">${esc(member.address)}</div>` : ""}
      ${!phones && !member.address ? '<p class="small-note">No phone or address on file.</p>' : ""}${find}${admin}`;
  }
  async function loadRoster() {
    const identity = sessionIdentity(), generation = state.generation;
    const container = document.querySelector("#roster-content");
    if (!container) return;
    container.setAttribute("aria-busy", "true");
    try {
      const inactive = document.querySelector("input[data-roster-inactive]")?.checked;
      const result = await api(`/roster${inactive ? "?inactive=1" : ""}`);
      if (sessionIdentity() !== identity || state.generation !== generation || !container.isConnected) return;
      state.roster = result;
      drawRoster();
    } catch (error) {
      if (container.isConnected) container.innerHTML = `<p class="form-error" role="alert">${esc(error.message)}</p>`;
    } finally { if (container.isConnected) container.setAttribute("aria-busy", "false"); }
  }
  function renderMembers() {
    document.title = "Accounts | Chinese American Bridge Club";
    app.innerHTML = header(`<span class="identity">${esc(state.user.name)}</span>${viewControl()}${button("Log out", "logout", "quiet")}`, false, "members-header") +
      `<main class="profile-page members-page"><div class="profile-heading"><p class="eyebrow">Administrators</p><h1>Accounts</h1></div>
      <section class="profile-section"><h2>Add a member</h2><p class="small-note">Create an account for a new member, then share the sign-in details privately.</p>${button("Add member", "add-member", "primary")}</section>
      <section class="profile-section"><h2>Deactivate a member</h2><p class="small-note">Block sign-in and remove future schedules. Past game records are kept.</p>${button("Deactivate member", "deactivate-member", "primary")}</section></main>`;
    void loadViewWildcards();
  }
  function renderDocuments() {
    document.title = "Documents | Chinese American Bridge Club";
    app.innerHTML = header(`<span class="identity">${esc(state.user.name)}</span>${viewControl()}${button("Log out", "logout", "quiet")}`, false, "documents-header") +
      `<main class="documents-page"><div class="documents-heading"><div><p class="eyebrow">Members’ library</p><h1>Documents</h1><p>${state.user.role === "admin" ? "Manage private club PDFs and choose who can view them." : "Club documents shared with all active members."}</p></div>${state.user.role === "admin" ? button("Upload document", "upload-document", "primary") : ""}</div>
      ${state.config?.preview ? `<p class="preview-line">Fictional preview only. Do not upload private club documents here.</p>` : ""}
      <div id="documents-content" aria-live="polite"><p>Loading documents…</p></div>
      <p class="small-note">PDFs are available only while signed in. Downloaded copies cannot be recalled if access changes later.</p></main>`;
    void loadViewWildcards();
    void loadDocuments();
  }
  async function loadDocuments() {
    const identity = sessionIdentity(), generation = state.generation, openRevision = documentOpenRevision;
    const container = document.querySelector("#documents-content");
    if (!container) return;
    container.setAttribute("aria-busy", "true");
    try {
      const result = await api("/documents");
      if (sessionIdentity() !== identity || state.generation !== generation || documentOpenRevision !== openRevision || !container.isConnected) return;
      state.documents = result.documents;
      const admin = state.user.role === "admin";
      container.innerHTML = result.documents.length ? `<ul class="document-list">${result.documents.map(row => `<li class="document-card">
        <div class="document-copy"><span class="document-visibility">${row.visibility === "admin" ? "Administrators only" : "All members"}</span><h2>${esc(row.title)}</h2>${row.description ? `<p class="document-description">${esc(row.description)}</p>` : ""}
        <p class="small-note">PDF · ${row.size < 1048576 ? Math.max(1, Math.ceil(row.size / 1024)) + " KB" : (row.size / 1048576).toFixed(2) + " MB"} · Uploaded ${dateLabel(row.created_at.slice(0, 10), { year: "numeric", month: "short", day: "numeric" })}</p></div>
        <div class="document-actions"><button class="quiet" type="button" data-action="open-document" data-document="${row.id}" aria-label="Open ${esc(row.title)}">Open</button><button class="quiet" type="button" data-action="download-document" data-document="${row.id}" aria-label="Download ${esc(row.title)}">Download</button>
        ${admin ? `<button class="quiet" type="button" data-action="edit-document" data-document="${row.id}" aria-label="Edit ${esc(row.title)}">Edit / replace</button><button class="text-button danger" type="button" data-action="delete-document" data-document="${row.id}" aria-label="Delete ${esc(row.title)}">Delete</button>` : ""}</div></li>`).join("")}</ul>` :
        `<div class="documents-empty"><h2>No documents yet</h2><p>${admin ? "Upload a PDF to start the club library. New documents are private to administrators by default." : "No documents have been shared with members yet."}</p></div>`;
    } catch (error) {
      if (sessionIdentity() === identity && state.generation === generation && documentOpenRevision === openRevision && container.isConnected)
        container.innerHTML = `<p role="alert">${esc(error.message)}</p>${button("Try again", "documents-retry", "quiet")}`;
    } finally { if (container.isConnected && documentOpenRevision === openRevision) container.removeAttribute("aria-busy"); }
  }
  async function downloadDocument(row) {
    const identity = sessionIdentity(), generation = state.generation;
    const blob = await api(`/documents/${row.id}/file?download=1`, "GET", undefined, "blob");
    if (sessionIdentity() !== identity || state.generation !== generation) return;
    const url = URL.createObjectURL(blob); documentUrls.add(url);
    const link = document.createElement("a"); link.href = url; link.download = row.filename;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => { URL.revokeObjectURL(url); documentUrls.delete(url); }, 300000);
  }
  async function openDocument(row) {
    const container = document.querySelector("#documents-content");
    if (!container) return;
    clearDocumentUrls(); documentViewOpen = true;
    const revision = documentOpenRevision, identity = sessionIdentity(), generation = state.generation;
    const current = () => documentViewOpen && revision === documentOpenRevision &&
      identity === sessionIdentity() && generation === state.generation && container.isConnected;
    const upload = document.querySelector('[data-action="upload-document"]');
    if (upload) upload.hidden = true;
    container.removeAttribute("aria-busy"); container.removeAttribute("aria-live");
    container.innerHTML = `<div class="pdf-reader"><div class="pdf-reader-heading">${button("Back to documents", "documents-back", "quiet")}<button type="button" class="quiet" data-action="download-document" data-document="${row.id}">Download PDF</button></div><h2 class="pdf-reader-title">${esc(row.title)}</h2><p class="small-note" role="status">Loading PDF viewer…</p></div>`;
    try {
      // Opaque preview origins can hide a classic script's referrer/base URL.
      // Resolve explicitly from the document instead of a relative specifier.
      const { createPdfViewer } = await import(new URL("./pdf-viewer.mjs", document.baseURI).href);
      if (!current()) return;
      activeDocumentViewer = createPdfViewer({ container, title: row.title, isCurrent: current,
        loadBytes: async () => {
          const blob = await api(`/documents/${row.id}/file`, "GET", undefined, "blob");
          return current() ? blob.arrayBuffer() : new ArrayBuffer(0);
        },
        onClose: route,
        onDownload: async () => { try { await downloadDocument(row); } catch (error) { if (current()) toast(error.message); } }
      });
    } catch {
      if (!current()) return;
      const status = container.querySelector('[role="status"]');
      status.setAttribute("role", "alert");
      status.textContent = "The PDF viewer could not load. Go back and try again, or use Download PDF. If this persists, ask the administrator to check the uploaded viewer files.";
    }
  }
  function editDocument(row) {
    openDialog(row ? "Edit or replace document" : "Upload document", `<form id="document-form" data-document="${row?.id || ""}" data-revision="${row?.revision || ""}" data-visibility="${row?.visibility || "admin"}">
      <label>Title<input name="title" required maxlength="120" value="${esc(row?.title || "")}"></label>
      <label>Description (optional)<textarea name="description" maxlength="1000" rows="3">${esc(row?.description || "")}</textarea></label>
      <label>Visibility<select name="visibility" aria-label="Document visibility"><option value="admin"${row?.visibility !== "members" ? " selected" : ""}>Administrators only</option><option value="members"${row?.visibility === "members" ? " selected" : ""}>All members</option></select></label>
      <label>${row ? "Replacement PDF (optional)" : "PDF file"}<input name="file" type="file" accept=".pdf,application/pdf"${row ? "" : " required"}></label>
      <p class="small-note">PDF only, up to 10 MB. ${row ? "Leave the file empty to keep the existing PDF. " : ""}Use trusted files without scripts, attachments or automatic actions.</p>
      <label class="remember-device"><input type="checkbox" name="confirmPublish" value="true"><span>I confirm this document may be viewed and downloaded by all active members. Required when publishing or replacing an all-member PDF.</span></label>
      <p class="small-note">Administrators only is the default for new uploads. Restricting visibility later cannot recall downloaded copies.</p>
      <p class="form-error" role="alert"></p><button class="primary wide" type="submit">Save document</button>${button("Cancel", "close-dialog", "quiet wide")}</form>`);
    dialog.querySelector('[name="title"]').focus();
  }
  window.addEventListener("pagehide", clearDocumentUrls);
  route();
})();
