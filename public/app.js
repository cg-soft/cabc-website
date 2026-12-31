(() => {
  const FRONTEND_VERSION = "1.0.1+f653a17752eb";
  const EXPECTED_BACKEND_VERSION = "1.0.1+a1d079cb32d4";
  // Newest first; dates describe source updates, not an installation's upload date.
  // Add a concise entry here when releasing a user-visible website change.
  const WEBSITE_CHANGES = [
    ["2026-12-30", "Guests can be made members before they register; they are emailed a link to finish."],
    ["2026-12-26", "Either partner can now delete their convention card, and the other gets an email."],
    ["2026-12-26", "Convention cards are simpler: Edit is now a button beside Print, Export and Import."],
    ["2026-12-26", "Convention cards now need a partner, fixed per card, who gets an email about the new card."],
    ["2026-12-25", "Choose in Profile which view you start on; the club logo and slideshow Exit go there too."],
    ["2026-12-24", "A simpler dance card: “Your registration” replaces “Your partnership” and its extra note."],
    ["2026-12-24", "Everyone signed in can now watch the slideshow from the View menu."],
    ["2026-12-24", "Credits now mention that Perplexity Computer helped build the website."],
    ["2026-12-22", "Turning off Guests allowed now keeps the guest pairs already registered."],
    ["2026-12-22", "Credits name the website's author and link to the source code on GitHub."],
    ["2026-12-21", "Administrators can reactivate a deactivated person as a guest, then make them a member."],
    ["2026-12-20", "Partnership map: an anonymous picture of who partners with whom, in clusters."],
    ["2026-12-20", "My Own Dates and the Standby and Director lists have a search box: find dates with a given person."],
    ["2026-12-20", "The Roster lists registered guests, marked as guests, with an Exclude guests checkbox."],
    ["2026-12-19", "The Home Screen app now loads the latest version each time it opens."],
    ["2026-12-19", "Members can invite a guest by email; guests see only their dates and can cancel them."],
    ["2026-12-18", "About now has a Credits section listing the third-party software and fonts we use."],
    ["2026-12-18", "New Convention cards view: each pair can share and edit a card, linked from the dance card."],
    ["2026-12-17", "Standby and Director views: click several dates to sign up or assign them all at once."],
    ["2026-12-16", "Administrators can manage the homepage slideshow: add pictures, phone versions, order and captions."],
    ["2026-12-15", "Administrators can edit the About text, using simple Markdown formatting."],
    ["2026-12-15", "Reports shows what administrators did while acting for others."],
    ["2026-12-15", "Reports lists recent administrator changes, with who made each one."],
    ["2026-12-15", "Accounts lets administrators make a member an administrator or remove that access."],
    ["2026-12-14", "Profile can create a private calendar link that keeps your phone calendar up to date."],
    ["2026-12-14", "Exported events read CABC with partner, CABC standby or CABC directing; Unavailable is skipped."],
    ["2026-12-14", "Exported calendar events now last three hours instead of having no length."],
    ["2026-12-13", "Saving a printout as PDF suggests a clear file name, such as CABC Roster 2026-12-13."],
    ["2026-12-13", "Printed sheets and the roster now show the club logo in the upper left corner."],
    ["2026-12-13", "Administrators acting for a member can register a guest even in no-guest games."],
    ["2026-12-12", "Administrators have a Reports view: pair frequency, sign-ins and members who never signed in."],
    ["2026-12-12", "Games can be marked Online with a checkbox on Add and Edit game."],
    ["2026-12-12", "Games can exclude guests; the Guests allowed box on Add and Edit game unregisters guest pairs."],
    ["2026-12-12", "Standby and Director views list every date; sign up for standby, or administrators assign."],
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
  // The right-hand pane of a two-pane view: the chosen date, an inline edit form (Game Types), and the list position to return to on phones.
  const emptyPane = () => ({ date: null, edit: null, returnY: null, dates: [], anchor: null, result: null });
  const isPhone = () => matchMedia("(max-width: 800px)").matches;
  const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const state = { pane: emptyPane(), token: null, csrfToken: null, user: null, config: null, month: null, selected: null, calendar: null, generation: 0, loginNotice: null, view: null, partnerPrefill: null, viewWildcards: null, actingMemberId: null, schedulingPending: false };
  let authRevision = 0, initialRestoreStarted = false;
  // The Documents page lives in documents.mjs and is loaded the first time it is opened; there is nothing to clear until then.
  let documentsScreen = null;
  const clearDocumentUrls = () => documentsScreen?.clear();
  const sessionIdentity = () => state.token || state.csrfToken;
  function clearIdentity() {
    clearDocumentUrls(); state.documents = null;
    authRevision++;
    state.token = null; state.csrfToken = null; state.user = null; state.startView = null;
    state.calendar = null; state.cards = null; state.viewWildcards = null; state.actingMemberId = null; state.view = null; state.partnerPrefill = null; state.openPartnerId = null; state.dateSearch = ""; state.pane = emptyPane(); state.rosterSelected = null; state.rosterCalendar = null;
  }
  function acceptIdentity(result) {
    clearDocumentUrls(); state.documents = null;
    authRevision++;
    state.token = result.token || null; state.csrfToken = result.csrfToken || null;
    state.user = result.member; state.startView = result.startView || "calendar"; state.calendar = null; state.selected = null;
    state.month = null; state.view = null; state.actingMemberId = null;
  }
  dialog.addEventListener("close", () => { if (!dialog.open) { dialog.replaceChildren(); } });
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
    if (screen.startsWith("cards/")) return "cards";
    if (screen === "slideshow/edit") return "slideshow";
    if (screen !== "calendar") return screen;
    return typeof state.view === "string" ? state.view : state.view ? `w${state.view}` : "calendar";
  };
  const viewList = () => {
    if (state.user?.role === "guest") return [["calendar", "My dates"], ["cards", "Convention cards"], ["slideshow", "Slideshow"], ["profile", "Profile"], ["about", "About"]];
    const admin = state.user?.role === "admin";
    return [["calendar", "Calendar"], ["own", "My Own Dates"], ["open", "Open Dates"], ...(admin ? [["types", "Game Types"]] : []), ...wildcardList().map(w => [`w${w.id}`, w.name]),
      ["cards", "Convention cards"], ["guests", "Invite a guest"], ["documents", "Documents"], ["profile", "Profile"], ["roster", "Roster"], ["network", "Partnership map"], ["slideshow", "Slideshow"],
      ...(admin ? [["members", "Accounts"], ["reports", "Reports"]] : []), ["about", "About"]];
  };
  const optionList = (list, current) => list.map(([value, label]) => `<option value="${value}"${value === current ? " selected" : ""}>${esc(label)}</option>`).join("");
  const viewOptions = () => optionList(viewList(), currentView());
  // Where this person starts: their Profile choice, or Calendar if that view is no longer theirs to open.
  const startView = () => {
    const view = state.startView || "calendar";
    return viewList().some(([value]) => value === view) || (state.user?.role !== "guest" && /^w\d+$/.test(view)) ? view : "calendar";
  };
  function openView(view) {
    const schedule = view === "own" || view === "open" || view === "types" || /^w\d+$/.test(view);
    const hash = schedule || view === "calendar" ? "#calendar" : `#${view}`;
    if (hash === "#calendar") { state.view = view === "calendar" ? null : /^w/.test(view) ? Number(view.slice(1)) : view; state.pane = emptyPane(); }
    if (location.hash === hash) route(); else location.hash = hash;
  }
  const viewControl = () => `<label class="acting-identity view-picker"><span>View</span><select data-view aria-label="View">${viewOptions()}</select></label>`;
  function drawViewBar() {
    const select = document.querySelector("select[data-view]");
    if (select) select.innerHTML = viewOptions();
  }
  // Pages other than the calendar learn the shared schedules in the background.
  async function loadViewWildcards() {
    if (state.calendar || state.viewWildcards || state.user?.role === "guest") return;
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
    container.hidden = location.hash === "#calendar" && state.view !== null && state.view !== "own" && state.view !== "open";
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
      member.id === state.actingMemberId && member.active !== 0 && !member.guest && !wildcardById(member.id))) {
      state.actingMemberId = null;
      toast("That person is no longer available. Scheduling has returned to Myself.");
    }
    const members = state.calendar.members.filter(member => member.active !== 0 && !member.guest && member.id !== state.user.id && !wildcardById(member.id));
    const selected = schedulingMember();
    container.innerHTML = `<label class="acting-identity"><span>Acting for</span><select data-acting="member" aria-label="Acting for">
      <option value="">Myself (${esc(state.user.name)})</option>${members.map(member => `<option value="${member.id}"${member.id === state.actingMemberId ? " selected" : ""}>${esc(member.name)} · #${member.id}</option>`).join("")}
      </select>${actingForMember() ? `<span class="acting-signed-in">Signed in as ${esc(state.user.name)}</span>` : ""}</label>`;
    if (status && actingForMember()) status.innerHTML = `<section class="acting-context" role="status" aria-label="Administrator scheduling"><div><strong>Acting for ${esc(selected.name)}</strong><p>Registration and team controls below apply to this person. Signed in as ${esc(state.user.name)}. Changes are recorded.</p></div>${button("Return to myself", "acting-reset", "text-button")}</section>`;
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
      throw Object.assign(new Error(result.error || "Unable to complete that request."), { status: response.status, data: result });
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
    document.body.className = screen === "home" || (screen === "slideshow" && state.user) ? "home" : "";
    if (screen.startsWith("email-opt-out/")) renderEmailOptOut(screen.slice("email-opt-out/".length));
    else if (screen === "email-opted-out") {
      document.title = "Email preferences | Chinese American Bridge Club";
      app.innerHTML = header(button("Home", "home", "quiet")) + '<main class="simple-page"><h1>Email notifications stopped</h1><p>You will no longer receive registration, cancellation or convention card emails. Your game registrations have not changed.</p><p>Sign in and open Email notifications to turn them back on.</p>' + button("Sign in", "login", "primary") + '</main>';
    }
    else if (screen === "login" && state.user) { openView(startView()); return; }
    else if (screen === "home") renderHome();
    else if (screen === "about") renderAbout();
    else if (screen === "help") renderHelp();
    else if (screen.startsWith("welcome/")) void renderGuestPage("renderWelcome", screen.slice(8));
    else if (state.user?.role === "guest" && !/^(calendar|cards|cards\/\d+|slideshow|profile|about|help)$/.test(screen)) { location.hash = "#calendar"; return; }
    else if (screen === "calendar" && state.user?.role === "guest") void renderGuestPage("renderDates");
    else if (screen === "guests" && state.user) void renderGuestPage("renderInvite");
    else if (screen === "calendar" && state.user) renderCalendar();
    else if ((screen === "cards" || /^cards\/\d+$/.test(screen)) && state.user) void renderCards();
    else if (screen === "documents" && state.user) void renderDocuments();
    else if (screen === "profile" && state.user) void renderProfile();
    else if (screen === "roster" && state.user) void renderRoster();
    else if (screen === "network" && state.user) void renderNetwork();
    else if (screen === "members" && state.user) { if (state.user.role !== "admin") { location.hash = "#calendar"; return; } void renderAccounts(); }
    else if (screen === "slideshow" && state.user) renderSlideshowView();
    else if (screen === "slideshow/edit" && state.user) { if (state.user.role !== "admin") { location.hash = "#slideshow"; return; } void renderSlideshow(); }
    else if (screen === "reports" && state.user) { if (state.user.role !== "admin") { location.hash = "#calendar"; return; } void renderReports(); }
    else renderLogin();
    window.scrollTo(0, 0);
  }
  // Slides come from the database (administrators manage them under Slideshow). These two are shown only if the list cannot be loaded or is empty.
  const BUILT_IN_SLIDES = [
    { src: "./slides/cabc-65.webp", alt: "Six club anniversary photos on green felt, centered on the group holding the CABC 65 sign.", note: "CABC 65th anniversary", collage: true },
    { src: "./slides/cabc-collage-2.webp", alt: "Club photos on green felt, centered on a group of members laughing together, with a bridge game, two members and the Harriet Kwong Memorial Trophy around it.", note: "Club members and trophy", collage: true, portrait: "./slides/cabc-collage-2-portrait.webp" }
  ];
  const slideAddress = (row, part) => `${window.CABC_API || ""}/api/slides/${row.id}/${part}?v=${row.revision}`;
  const homeSlides = rows => rows?.length ? rows.map(row => ({ src: slideAddress(row, "image"), alt: row.alt, note: row.caption, collage: row.contain,
    portrait: row.hasPortrait ? slideAddress(row, "portrait") : null })) : BUILT_IN_SLIDES;
  // The home page and the signed-in Slideshow view show the same full-screen pictures; only the buttons differ.
  function renderHome() {
    document.title = "Chinese American Bridge Club · San Francisco";
    renderPictures(header(button("About", "about", "photo-outline") + button("Help", "help", "photo-outline") + button("Login", "login", "photo-solid"), true, "home-with-help"));
  }
  function renderSlideshowView() {
    document.title = "Slideshow | Chinese American Bridge Club";
    const edit = state.user.role === "admin" ? button("Edit", "edit-slideshow", "photo-outline") : "";
    renderPictures(header(edit + button("Exit", "exit-slideshow", "photo-solid"), true));
    void loadViewWildcards();
  }
  function renderPictures(headerHtml) {
    const page = location.hash.slice(1) || "home";
    let slides = state.slides ? homeSlides(state.slides) : null;
    slide = 0;
    app.innerHTML = `
      <main class="home-scene">
        <figure class="slideshow" tabindex="0" aria-label="Bridge club slideshow. Press Space to pause or resume."></figure>
        ${headerHtml}
      </main>`;
    const figure = app.querySelector("figure");
    const counter = () => `${String(slide + 1).padStart(2, "0")} <span>/ ${String(slides.length).padStart(2, "0")}</span>`;
    const paint = () => {
      figure.innerHTML = slides.map(({ src, alt, collage, portrait }, i) => {
        const img = `<img class="slide${collage ? " slide-collage" : ""}${portrait ? " slide-has-portrait" : ""}${i === slide ? " active" : ""}" src="${esc(src)}" alt="${esc(alt)}" aria-hidden="${i !== slide}"${i !== slide ? ' fetchpriority="low" decoding="async"' : ""}>`;
        return portrait ? `<picture><source media="(max-aspect-ratio: 3/5)" srcset="${esc(portrait)}">${img}</picture>` : img;
      }).join("") + `<figcaption><span class="slide-counter">${counter()}</span><span class="slide-note"><span class="slide-credit">${esc(slides[slide].note)}</span><span class="pause-hint"> · Space to pause</span></span></figcaption>`;
    };
    if (slides) paint();
    else void (async () => {
      try { state.slides = (await api("/slides")).slides; } catch { state.slides = []; }
      if (!figure.isConnected || (location.hash.slice(1) || "home") !== page) return;
      slides = homeSlides(state.slides); paint();
    })();
    paused = false;
    figure.addEventListener("focus", () => { paused = true; });
    figure.addEventListener("keydown", (event) => { if (event.code === "Space") { event.preventDefault(); paused = !paused; toast(paused ? "Slideshow paused." : "Slideshow resumed."); } });
    slideTimer = setInterval(() => {
      if (!slides || slides.length < 2 || paused || document.hidden || figure.matches(":hover") || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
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
  // Third-party software and material the site depends on: name, what it is used for, license, and where to find it.
  const CREDITS = [
    ["Convention card editor", "bridge-craftwork/convention-card v0.65.0, the editor behind Convention cards", "MIT or Apache-2.0", "https://github.com/bridge-craftwork/convention-card"],
    ["Vue", "Runs the convention card editor", "MIT", "https://vuejs.org/"],
    ["Vite and its Vue plugin", "Builds the convention card editor", "MIT", "https://vite.dev/"],
    ["PDF.js", "Mozilla's PDF reader, used for Documents", "Apache-2.0", "https://mozilla.github.io/pdf.js/"],
    ["Nodemailer", "Sends the notification emails", "MIT-0", "https://nodemailer.com/"],
    ["Node.js", "Runs the website's server, including its built-in SQLite database", "MIT", "https://nodejs.org/"],
    ["DM Sans and Libre Caslon Display", "Page fonts, served by Google Fonts", "SIL Open Font License", "https://fonts.google.com/"],
    ["Barlow Condensed", "Type on the printed-style convention card", "SIL Open Font License", "https://fonts.google.com/specimen/Barlow+Condensed"],
    ["ACBL convention card forms", "The ACBL Classic and ACBL New card layouts remain the property of the American Contract Bridge League", "ACBL", "https://www.acbl.org/"]
  ];

  function renderAbout() {
    document.title = "About | Chinese American Bridge Club";
    app.innerHTML = header(state.user ? viewControl() + button("Log out", "logout", "quiet") : button("Home", "home", "quiet") + button("Login", "login", "primary")) +
      `<main class="simple-page about-page"><h1>About the club</h1>
      <div class="about-text" data-about-text aria-live="polite" ${state.aboutText === undefined ? "hidden" : ""}></div>
      ${state.user?.role === "admin" ? `<p class="about-edit">${button("Edit About text", "edit-about", "quiet")}</p>` : ""}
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
      <details class="version-panel credits-panel" aria-labelledby="credits-heading"><summary id="credits-heading">Credits</summary><div class="version-content">
      <p class="credits-author">Website by Christian Goetze, built with help from <a href="https://www.perplexity.ai/computer" target="_blank" rel="noopener noreferrer">Perplexity Computer</a>. The <a href="https://github.com/cg-soft/cabc-website" target="_blank" rel="noopener noreferrer">source code is on GitHub</a>, under the MIT License.</p>
      <p class="changes-note">It is built with the following third-party software and material. Thank you to their authors.</p>
      <ul class="credits-list">${CREDITS.map(([name, use, license, url]) => `<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a><span>${esc(use)}. License: ${esc(license)}.</span></li>`).join("")}</ul>
      </div></details>
      </main>`;
    void loadBackendVersion(app.querySelector(".version-panel"));
    void showAboutText();
    if (state.user) void loadViewWildcards();
  }
  // The text of the About page is Markdown that administrators can edit; until one is saved, this built-in text is shown.
  const DEFAULT_ABOUT = `The Chinese American Bridge Club is an invitational club offering sanctioned ACBL games every Monday at 11:30 AM. It is the oldest club in San Francisco, founded more than 65 years ago. Its uniqueness lies in the fact that it was founded as a social club to promote friendships throughout the community. Visitors are welcome but must be a guest of a member. If you are interested in playing or need more information, please email the club.

## Visit & contact

**Chinese American Bridge Club**
c/o Masonic Brotherhood Center
855 Brotherhood Way
San Francisco, CA 94132

**Contact:** Sue Papilion
[Suepapilion@icloud.com](mailto:Suepapilion@icloud.com)

**Director:** Art Quey`;
  let markdownModule = null;
  async function showAboutText() {
    const target = app.querySelector("[data-about-text]");
    if (!target) return;
    try { markdownModule ||= await importModule("markdown.mjs"); } catch { markdownModule = null; }
    if (state.aboutText === undefined) {
      try { state.aboutText = (await api("/about")).text; } catch { state.aboutText = null; }
    }
    if (!target.isConnected) return;
    const text = state.aboutText ?? DEFAULT_ABOUT;
    // Without the renderer (a failed download) the text is still shown, as plain text.
    if (markdownModule) target.innerHTML = markdownModule.renderMarkdown(text); else target.textContent = text;
    target.hidden = false;
  }
  async function editAbout() {
    try { markdownModule ||= await importModule("markdown.mjs"); } catch { toast("The editor could not be loaded. Reload the page and try again."); return; }
    try { state.aboutText = (await api("/about")).text; } catch { /* edit the text already loaded */ }
    openDialog("Edit About text", `<form id="about-form"><label>Text (Markdown)<textarea name="text" rows="14" maxlength="6000" required spellcheck="true">${esc(state.aboutText ?? DEFAULT_ABOUT)}</textarea></label>
      <p class="small-note">Blank line for a new paragraph, <code>## Heading</code>, <code>- list item</code>, <code>**bold**</code>, <code>*italic*</code>, <code>[text](https://address)</code>. Line breaks within a paragraph are kept.</p>
      <div class="about-preview about-text" data-about-preview hidden></div><p class="form-error" role="alert"></p>
      <button type="submit" class="primary wide">Save</button>${button("Preview", "about-preview", "quiet wide")}${button("Reset to original text", "about-reset", "quiet wide")}${button("Cancel", "close-dialog", "quiet wide")}</form>`);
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
      ${valid ? `<p>This stops registration, cancellation and convention card emails for the account associated with this link. It does not change any game registrations.</p>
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
      if (state.config.preview && container.isConnected) container.innerHTML = `<div class="preview-access"><p>Private preview · sample members & dates</p><div>${button("Try member view", "preview-member", "text-button")}${button("Try administrator view", "preview-admin", "text-button")}${button("Try guest view", "preview-guest", "text-button")}</div></div>`;
    } catch { if (container.isConnected) container.innerHTML = '<p class="form-error" role="alert">The service is unavailable. Please try again later.</p>'; }
  }
  // The calendar screen and its schedule panels live in calendar.mjs and panels.mjs and are loaded with the calendar.
  let calendar = null, panels = null;
  const calendarShell = () => calendar.shell();
  const drawCalendar = () => { calendar.draw(); calendar.applySearch(); };
  const danceCard = () => calendar.danceCard();
  const paneView = () => calendar.paneView();
  function buildScreens(modules) {
    panels = modules.panels.createPanels({ state, esc, dateLabel, timeLabel, button, schedulingMember, wildcardById, partnerWildcardType, wildcardStatus, eventLine, typeName, wildcardScheduleTitle, GAME_TYPE_LABELS });
    calendar = modules.calendar.createCalendar({ document, state, app, esc, dateLabel, timeLabel, button, header, viewControl, installHelp, drawActingControls, drawViewBar, schedulingMember, actingForMember, wildcardById, wildcardList, partnerWildcardType, wildcardStatus, pairRowsFor, typeName, typeTag, panels, cardLink });
  }
  const loadPanels = async () => {
    if (calendar) return;
    try { const [panelsModule, calendarModule] = await Promise.all([importModule("panels.mjs"), importModule("calendar.mjs")]); buildScreens({ panels: panelsModule, calendar: calendarModule }); }
    catch { throw new Error("The calendar could not be loaded. Reload the page and try again."); }
  };
  async function renderCalendar() {
    document.title = "Playing dates | Chinese American Bridge Club";
    try { await loadPanels(); } catch (error) { app.innerHTML = header(`<span class="identity">${esc(state.user.name)}</span>${viewControl()}${button("Log out", "logout", "quiet")}`, false, "calendar-header") + `<main class="calendar-page"><p class="form-error" role="alert">${esc(error.message)}</p></main>`; return; }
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
      await loadPanels();
      if (generation !== state.generation || !container.isConnected) return;
      state.calendar = response;
      if (!state.cards) void loadCards();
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
  const eventLine = game => [(game.event_type || game.eventType) === "teams" ? "Team event" : "", typeName(game), game.online ? "Online" : ""].filter(Boolean).join(" · ");
  const typeTag = game => eventLine(game) ? `<span class="event-type">${esc(eventLine(game))}</span>` : "";
  const gameTypeSelect = (selected, label = "ACBL game type") => `<select name="gameType" aria-label="${label}">${Object.entries(GAME_TYPE_LABELS).map(([value, text]) => `<option value="${value}"${value === selected ? " selected" : ""}>${text}</option>`).join("")}</select>`;
  function scrollToPane(panel) {
    panel?.focus({ preventScroll: true });
    if (isPhone()) panel?.scrollIntoView({ behavior: reducedMotion() ? "instant" : "smooth", block: "start" });
  }
  // After registering or cancelling on a phone, go back to where the list was.
  function returnToPaneList() {
    if (!paneView() || state.pane.returnY == null) return;
    const y = state.pane.returnY; state.pane.returnY = null;
    window.scrollTo({ top: y, behavior: reducedMotion() ? "instant" : "smooth" });
  }
  async function selectPaneDate(date) {
    const config = paneView();
    if (!config) return;
    state.partnerPrefill = state.view === "open" && state.openPartnerId ? { date, memberId: state.openPartnerId } : null;
    state.pane = { date, edit: null, returnY: isPhone() ? window.scrollY : null, dates: [date], anchor: date, result: null };
    state.selected = date;
    if (state.calendar.games.some(g => g.date === date)) drawCalendar();
    else { state.month = date.slice(0, 7); await loadCalendar(); }
    if (config.edit) { if (state.user?.role === "admin") await manageGame("edit-game"); return; }
    scrollToPane(app.querySelector(".open-detail"));
  }
  // The print code lives in print.mjs and is loaded the first time someone prints.
  let printModule = null;
  const loadPrint = () => printModule ||= importModule("print.mjs")
    .catch(() => { printModule = null; throw new Error("Printing is unavailable. Reload the page and try again."); });
  const wildcardScheduleTitle = wildcard => ({ standby: "Standby Schedule", unavailable: "Dates marked Unavailable", guest: "Guest Schedule", director: "Director Schedule" }[wildcard.type] || wildcard.name);
  const printContext = () => ({ member: schedulingMember(), calendar: state.calendar, gameTypeLabels: GAME_TYPE_LABELS, esc, dateLabel, eventLine, partnerWildcardType, wildcardScheduleTitle });
  // Without a wildcard: the signed-in (or selected) member's own card. With one: who is on that wildcard on each date.
  async function printDancecard(wildcardCard = null, typeFilter = null) {
    const { dancecardPrintHtml, printSheet } = await loadPrint();
    // The member's name joins the suggested PDF file name only when an administrator prints for someone else.
    printSheet(dancecardPrintHtml(printContext(), wildcardCard, typeFilter), !wildcardCard && !typeFilter && actingForMember() ? schedulingMember().name : "");
  }
  function openDialog(title, content) {
    dialog.innerHTML = `<div class="dialog-heading"><h2 id="dialog-title">${title}</h2>${button("×", "close-dialog", "close-button")}</div>${content}`;
    dialog.querySelector(".close-button").setAttribute("aria-label", "Close dialog");
    if (!dialog.open) dialog.showModal();
  }
  // `date` is given when editing straight from the Game Types list, which may show dates outside the displayed month.
  async function manageGame(mode) {
    const selected = state.calendar.games.find(game => game.date === state.selected);
    if (!selected || state.user.role !== "admin") return;
    const token = sessionIdentity(), generation = state.generation;
    const plan = await api(`/games/${selected.id}/manage`);
    if (sessionIdentity() !== token || state.generation !== generation || state.selected !== selected.date) return;
    const game = plan.game;
    const summary = `<div class="game-summary"><p><strong>${esc(game.name || "Unnamed game")}</strong></p><p>${dateLabel(game.date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })} · ${timeLabel(game.time)} Pacific</p><p>${game.event_type === "teams" ? "Teams" : "Pairs"}${typeName(game) ? ` · ${esc(typeName(game))}` : ""} · ${plan.registrationCount} registered member${plan.registrationCount === 1 ? "" : "s"} · ${plan.teamCount} team${plan.teamCount === 1 ? "" : "s"}</p></div>`;
    const attrs = `data-game="${game.id}" data-revision="${esc(plan.revision)}"`;
    if (mode === "delete-game") {
      openDialog("Delete this game?", `${summary}<p>This permanently deletes this game and all its registrations and teams. Member accounts and other games will not change. This cannot be undone.</p><p class="small-note">Previously imported calendar files will not update automatically.</p><form id="delete-game-form" ${attrs}><p class="form-error" role="alert"></p><button type="submit" class="danger-primary wide">Delete game</button>${button("Cancel", "close-dialog", "quiet wide")}</form>`);
      dialog.querySelector('#delete-game-form [data-action="close-dialog"]').focus();
    } else {
      // Game Types edits in its detail pane; every other view keeps the dialog.
      const inline = Boolean(paneView()?.edit);
      const form = `${summary}<form id="edit-game-form" ${attrs}><label>Game name (optional)<input name="name" value="${esc(game.name)}" maxlength="80" autocomplete="off"></label><label>Date<input name="date" type="date" value="${game.date}" min="${state.calendar.today}" required></label><label>Start time (Pacific)<input name="time" type="time" value="${game.time}" required></label><label>ACBL game type${gameTypeSelect(game.acbl_game_type || "club-game")}</label><label class="remember-device"><input type="checkbox" name="guestsAllowed"${game.guests_allowed === false ? "" : " checked"}><span>Guests allowed</span></label><label class="remember-device"><input type="checkbox" name="online"${game.online ? " checked" : ""}><span>Online game</span></label><p class="small-note">${plan.guestPairCount ? `${plan.guestPairCount} pairing${plan.guestPairCount === 1 ? " with a guest stays" : "s with a guest stay"} registered even if Guests allowed is unchecked. ` : ""}Registrations, partnerships and teams stay with this game. Pairs or Teams is fixed, but the ACBL game type can change. Let registered players know about schedule changes; imported calendar files will not update automatically.</p><p class="form-error" role="alert"></p><button type="submit" class="primary wide">Save changes</button>${button("Cancel", inline ? "edit-cancel" : "close-dialog", "quiet wide")}<p class="dialog-danger">${button("Delete game…", "delete-from-edit", "text-button danger")}</p></form>`;
      if (!inline) { openDialog("Edit game", form); return; }
      state.pane.edit = { date: game.date, html: `${button("‹ Back to list", "edit-cancel", "back-link")}<h2>Edit game</h2>${form}` };
      drawCalendar();
      const panel = app.querySelector(".open-detail");
      scrollToPane(panel);
      panel?.querySelector('[name="name"]')?.focus({ preventScroll: true });
    }
  }
  async function enter(result) {
    acceptIdentity(result);
    // A link to a particular page still opens that page after signing in.
    if (/^#(cards(\/\d+)?|documents|roster|network|guests|slideshow|profile|members|reports)$/.test(location.hash)) route();
    else openView(startView());
  }
  document.addEventListener("input", event => {
    if (event.target.matches("input[data-roster-search]")) rosterScreen?.draw();
    if (event.target.matches("input[data-date-search]")) { state.dateSearch = event.target.value; calendar?.applySearch(); }
  });
  document.addEventListener("change", event => {
    const actingSelect = event.target.closest('select[data-acting="member"]');
    if (actingSelect) {
      if (state.schedulingPending || dialog.open || document.querySelector("#calendar-content")?.getAttribute?.("aria-busy") === "true") { actingSelect.value = state.actingMemberId || ""; return; }
      state.actingMemberId = actingSelect.value ? Number(actingSelect.value) : null;
      state.generation++;
      if (location.hash === "#profile") { drawActingControls(); void profileScreen?.load(); return; }
      drawCalendar(); return;
    }
    if (event.target.closest("input[data-roster-inactive]")) { void rosterScreen?.load(); return; }
    if (event.target.closest("input[data-roster-no-guests]")) { rosterScreen?.draw(); return; }
    if (event.target.closest("select[data-open-partner]")) {
      state.openPartnerId = event.target.value ? Number(event.target.value) : null;
      if (state.view === "open") drawCalendar();
      return;
    }
    if (event.target.closest("select[data-game-type-filter]")) {
      state.gameTypeFilter = event.target.value;
      if (state.view === "types") drawCalendar();
      return;
    }
    const select = event.target.closest("select[data-view]");
    if (!select) return;
    if (document.querySelector("#calendar-content")?.getAttribute?.("aria-busy") === "true") { select.value = currentView(); return; }
    const view = select.value;
    if (view === "calendar" || view === "own" || view === "open" || view === "types" || /^w\d+$/.test(view)) {
      state.view = view === "own" || view === "open" || view === "types" ? view : view === "calendar" ? null : Number(view.slice(1));
      state.pane = emptyPane();
      if (location.hash === "#calendar") drawCalendar(); else location.hash = "#calendar";
    } else if (location.hash !== `#${view}`) location.hash = `#${view}`;
  });
  // The club logo is the "home" convention: signed in, it drops every temporary choice and returns to the start view.
  function resetToDefault() {
    if (state.schedulingPending) return;
    if (!state.user) { if (location.hash === "#home" || !location.hash) route(); else location.hash = "#home"; return; }
    state.view = null; state.selected = null; state.month = null; state.actingMemberId = null;
    state.partnerPrefill = null; state.openPartnerId = null; state.pane = emptyPane(); state.gameTypeFilter = "all"; state.calendar = null; state.roster = null; state.rosterSelected = null; state.rosterCalendar = null;
    openView(startView());
  }
  const clubLogo = document.querySelector(".floating-club-logo");
  if (typeof clubLogo?.addEventListener === "function") {
    clubLogo.addEventListener("click", resetToDefault);
    clubLogo.addEventListener("keydown", event => { if (event.key === "Enter") resetToDefault(); });
  }
  // One handler per data-action; several names may share a handler.
  // Standby and Director views: sign a member up for the duty on one date, or take them off it.
  async function dutyChange(control, change) {
    const { game, member, duty } = control.dataset, memberId = Number(member), gameId = Number(game);
    const other = memberId !== state.user.id;
    const body = other ? { memberId, revision: state.calendar.registrationRevisions?.[gameId], confirm: true } : {};
    const who = state.calendar.members.find(m => m.id === memberId)?.name || "Person";
    const wildcard = wildcardById(Number(duty)), dutyLabel = wildcard?.type === "director" ? "director" : "standby";
    control.disabled = true;
    try {
      if (change === "add") await api(`/games/${gameId}/entry`, "POST", { partnerId: Number(duty), ...body });
      else await api(`/games/${gameId}/entry`, "DELETE", body);
      await loadCalendar();
      returnToPaneList();
      toast(change === "add" ? `${other ? who : "You"} ${other ? "is" : "are"} now ${dutyLabel === "director" ? "the director" : "on standby"} for this date.` : `${other ? who : "You"} ${other ? "was" : "were"} removed as ${dutyLabel}.`);
    } catch (error) {
      toast(error.message);
      if (state.user) await loadCalendar();
    } finally { if (control.isConnected) control.disabled = false; }
  }
  // Standby and Director: click a date to select it, click again to deselect it, and shift-click to select a range.
  async function dutySelect(control) {
    const date = control.dataset.jump, pane = state.pane, wildcard = wildcardById(state.view);
    // Members only see the director; only administrators can assign one, so there is nothing to combine.
    if (wildcard?.type === "director" && state.user.role !== "admin") { await selectPaneDate(date); return; }
    const rows = [...app.querySelectorAll('tr[data-action="duty-select"]')].map(row => row.dataset.jump);
    let dates = new Set(pane.dates || []);
    if (state.shiftKey && pane.anchor && rows.includes(pane.anchor)) {
      const [from, to] = [rows.indexOf(pane.anchor), rows.indexOf(date)].sort((a, b) => a - b);
      for (const day of rows.slice(from, to + 1)) dates.add(day);
    } else if (dates.has(date)) dates.delete(date); else dates.add(date);
    dates = [...dates].sort();
    pane.anchor = date; pane.result = null;
    if (dates.length === 1) { await selectPaneDate(dates[0]); return; }
    pane.dates = dates; pane.date = null; pane.edit = null;
    drawCalendar();
  }
  async function dutyBatch(control, change) {
    const wildcard = wildcardById(state.view), pane = state.pane;
    if (!wildcard || !["standby", "director"].includes(wildcard.type) || (pane.dates || []).length < 2) return;
    const form = control.closest("[data-batch]");
    const lookup = new Map(state.calendar.upcomingGames.map(game => [game.date, game.gameId]));
    const dates = [...pane.dates], body = { dutyId: wildcard.id, action: change, gameIds: dates.map(date => lookup.get(date)).filter(Boolean) };
    const chosen = Number(form.elements.memberId?.value);
    if (chosen && chosen !== state.user.id) body.memberId = chosen;
    if (form.elements.replace) body.replace = form.elements.replace.checked;
    form.querySelectorAll("button").forEach(b => { b.disabled = true; });
    try {
      const result = await api("/duty-batch", "POST", body);
      const skipped = result.results.filter(row => row.status === "skipped").map(row => ({ date: row.date, reason: row.reason }));
      for (const date of dates) if (!lookup.get(date)) skipped.push({ date, reason: "This date is no longer on the calendar." });
      const who = chosen && chosen !== state.user.id ? state.calendar.members.find(m => m.id === chosen)?.name : null;
      const title = `${wildcard.type === "director" ? "Director" : "Standby"}${who ? ` · ${who}` : ""}`;
      state.pane = { ...emptyPane(), result: { done: result.done, skipped: skipped.sort((a, b) => a.date.localeCompare(b.date)), title }, returnY: pane.returnY };
      await loadCalendar();
      toast(result.done ? `${result.done} ${result.done === 1 ? "date" : "dates"} changed.` : "No dates were changed.");
      scrollToPane(app.querySelector(".open-detail"));
    } catch (error) {
      toast(error.message);
      form.querySelectorAll("button").forEach(b => { b.disabled = false; });
      if (state.user) await loadCalendar();
    }
  }
  const ACTIONS = {
    "duty-select": async control => dutySelect(control),
    "duty-clear": async () => { state.pane = emptyPane(); drawCalendar(); },
    "batch-review": async () => scrollToPane(app.querySelector(".open-detail")),
    "duty-batch-add": async control => dutyBatch(control, "add"),
    "duty-batch-remove": async control => dutyBatch(control, "remove"),
    // Leaving the slideshow must not reopen it when it is the start view.
    "exit-slideshow": async () => { state.view = null; openView(startView() === "slideshow" ? "calendar" : startView()); },
    "edit-slideshow": async () => { location.hash = "#slideshow/edit"; },
    "show-slideshow": async () => { location.hash = "#slideshow"; },
    "home": async (control, action) => {
      location.hash = `#${action}`; return;
    },
    "documents-back": async (control, action) => {
      route(); return;
    },
    "documents-retry": async (control, action) => {
      await documentsScreen?.load();
    },
    "upload-document": async (control, action) => {
      documentsScreen?.manage(action, control);
    },
    "open-document": async (control, action) => {
      await documentsScreen?.openOrDownload(action, control);
    },
    "install-app": async (control, action) => {
      openDialog("Add CABC to your iPhone", `<ol class="install-steps"><li>Open the club website in <strong>Safari</strong> on your iPhone.</li><li>Open <strong>Share</strong>, then choose <strong>Add to Home Screen</strong>. You may need to scroll through the actions.</li><li>If offered, turn on <strong>Open as Web App</strong>, then tap <strong>Add</strong>.</li></ol><p class="small-note">Use the new CABC Calendar icon to open the calendar. Sign in when asked. An internet connection is required; registrations are never queued offline. A fresh launch may require signing in again.</p>${button("Done", "close-dialog", "primary wide")}`);
      return;
    },
    "close-dialog": async (control, action) => {
      if (dialog.dataset.passwordPending === "true" || dialog.dataset.memberPending === "true" || dialog.dataset.gamePending === "true" || state.schedulingPending) return;
      dialog.close(); return;
    },
    "preview": async (control, action) => {
      control.disabled = true; await enter(await api("/preview", "POST", { role: action === "preview-admin" ? "admin" : action === "preview-guest" ? "guest" : "member" })); return;
    },
    "logout": async (control, action) => {
      await api("/logout", "POST", {});
      clearIdentity(); location.hash = "#login";
      return;
    },
    "export-games": async (control, action) => {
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
    },
    "print-roster": async (control, action) => {
      document.body.classList.remove("printing-dancecard");
      // The page title becomes the suggested PDF file name.
      const pageTitle = document.title;
      document.title = `CABC Roster ${new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" })}`;
      addEventListener("afterprint", () => { document.title = pageTitle; }, { once: true });
      window.print(); return;
    },
    "print-dancecard": async (control, action) => {
      await printDancecard(state.view ? wildcardById(state.view) : null, state.view === "types" ? (Object.hasOwn(GAME_TYPE_LABELS, state.gameTypeFilter) ? state.gameTypeFilter : "all") : null); return;
    },
    "previous": async (control, action) => {
      if (action === "today") { state.month = null; state.selected = null; }
      if (action === "previous" || action === "next") {
        const months = state.calendar.months;
        const index = months.indexOf(state.month) + (action === "next" ? 1 : -1);
        if (!months[index]) return;
        state.month = months[index]; state.selected = null;
      }
      await loadCalendar(); return;
    },
    "add-date": async (control, action) => {
      openDialog("Add a playing date", `<form id="date-form"><label>Game name (optional)<input name="name" maxlength="80" autocomplete="off" placeholder="For example, Monday Duplicate"></label><label>Event type<select name="eventType" aria-label="Event type"><option value="pairs">Pairs</option><option value="teams">Teams (two pairs)</option></select></label><label>ACBL game type${gameTypeSelect("club-game")}</label><label>Date<input name="date" type="date" min="${state.config.today}" value="${defaultGameDate()}" required></label><label>Start time (Pacific)<input name="time" type="time" value="11:30" required></label><label class="remember-device"><input type="checkbox" name="guestsAllowed" checked><span>Guests allowed</span></label><label class="remember-device"><input type="checkbox" name="online"><span>Online game</span></label><p class="small-note">Pairs or Teams is fixed when the date is created; the ACBL game type can be changed later.</p><p class="form-error" role="alert"></p><button type="submit" class="primary wide">Add date</button></form>`);
    },
    "delete-from-edit": async (control, action) => {
      // Hand over to the usual confirmation: same game, same place to return to afterwards.
      if (dialog.dataset.gamePending === "true") return;
      control.disabled = true;
      try { await manageGame("delete-game"); } finally { if (control.isConnected) control.disabled = false; }
      return;
    },
    "edit-game": async (control, action) => {
      control.disabled = true;
      try { await manageGame(action); } finally { if (control.isConnected) control.disabled = false; }
    },
    "edit-about": async () => editAbout(),
    ...Object.fromEntries(["slide-add", "slide-edit", "slide-up", "slide-down", "slide-toggle", "slide-delete"].map(name =>
      [name, async control => { control.disabled = true; try { await slidesScreen?.action(name, control); } finally { if (control.isConnected) control.disabled = false; } }])),
    "about-preview": async () => {
      const box = dialog.querySelector("[data-about-preview]");
      box.hidden = !box.hidden;
      if (!box.hidden) box.innerHTML = markdownModule.renderMarkdown(dialog.querySelector('[name="text"]').value);
    },
    "about-reset": async control => {
      if (!confirm("Replace the About text with the original built-in text? Your edited text will be lost.")) return;
      control.disabled = true;
      try { await api("/about", "POST", { reset: true }); state.aboutText = null; dialog.close(); await showAboutText(); toast("About text reset to the original."); }
      catch (error) { control.disabled = false; toast(error.message || "The About text could not be reset."); }
    },
    "add-member": async () => accountsAction(accounts => accounts.addMember()),
    "make-member": async control => { control.disabled = true; try { await accountsAction(accounts => accounts.chooseGuest()); } finally { if (control.isConnected) control.disabled = false; } },
    "reactivate-guest": async control => { control.disabled = true; try { await accountsAction(accounts => accounts.chooseReactivation()); } finally { if (control.isConnected) control.disabled = false; } },
    "change-role": async control => { control.disabled = true; try { await accountsAction(accounts => accounts.chooseRole()); } finally { if (control.isConnected) control.disabled = false; } },
    "deactivate-member": async control => { control.disabled = true; await accountsAction(accounts => accounts.chooseDeactivation()); },
    "acting-reset": async (control, action) => {
      if (state.schedulingPending || dialog.open || document.querySelector("#calendar-content")?.getAttribute?.("aria-busy") === "true") return;
      state.actingMemberId = null;
      state.generation++; drawCalendar(); return;
    },
    "roster-select": async (control, action) => {
      await rosterScreen?.select(control.dataset.key);
    },
    "roster-act-for": async (control, action) => {
      const member = rosterScreen?.selectedMember();
      if (state.user.role !== "admin" || !member || member.id == null || state.schedulingPending) return;
      state.actingMemberId = member.id; state.generation++;
      if (action === "roster-act-for") { state.view = null; state.selected = null; state.pane = emptyPane(); state.calendar = null; }
      location.hash = action === "roster-act-for" ? "#calendar" : "#profile";
      return;
    },
    "find-dates-together": async (control, action) => {
      const member = rosterScreen?.selectedMember();
      if (!member || member.id == null) return;
      state.openPartnerId = member.id; state.view = "open"; state.pane = emptyPane(); state.partnerPrefill = null;
      location.hash = "#calendar";
      return;
    },
    "edit-cancel": async (control, action) => {
      state.pane.edit = state.pane.date = null; drawCalendar(); return;
    },
    "duty-add": async control => dutyChange(control, "add"),
    "duty-remove": async control => dutyChange(control, "remove"),
    "duty-assign": async control => {
      const select = control.closest("form")?.elements.memberId;
      if (!select?.value) { toast("Choose a person first."); return; }
      control.dataset.member = select.value;
      await dutyChange(control, "add");
    },
    "pane-select": async (control, action) => {
      await selectPaneDate(control.dataset.jump); return;
    },
    "wildcard-jump": async (control, action) => {
      const jump = control.dataset.jump;
      // From Open Dates with a possible partner chosen, the registration pane opens with that partner selected.
      state.partnerPrefill = state.view === "open" && state.openPartnerId ? { date: jump, memberId: state.openPartnerId } : null;
      state.view = null;
      state.month = jump.slice(0, 7); state.selected = jump;
      await loadCalendar();
      if (isPhone()) scrollToPane(app.querySelector(".dance-card"));
      else app.querySelector(`.calendar-grid [data-date="${state.selected}"]`).focus({ preventScroll: true });
      return;
    },
    "cancel": async (control, action) => {
      const game = state.calendar.games.find(g => g.date === state.selected);
      const own = state.calendar.entries.find(e => e.game_id === game.id && e.member_id === schedulingMember().id);
      const teamed = (state.calendar.teams || []).some(team => team.game_id === game.id && team.memberIds.includes(schedulingMember().id));
      const partnerNote = own?.partner_id && !partnerWildcardType(own.partner_id) ? " The partner will remain registered and be listed as looking for a partner." : "";
      openDialog(actingForMember() ? `Cancel registration for ${esc(schedulingMember().name)}?` : "Cancel your registration?", `<p>${actingForMember() ? esc(schedulingMember().name) : "You"} will be removed from the game on ${dateLabel(game.date)}.${partnerNote}${teamed ? " The team will dissolve. The other pair will stay registered together and become available for another team." : ""}</p><form id="cancel-form" data-game="${game.id}"><p class="form-error" role="alert"></p><button type="submit" class="primary wide">${actingForMember() ? "Yes, cancel this registration" : "Yes, cancel my registration"}</button>${button("Keep registration", "close-dialog", "quiet wide")}</form>`);
      dialog.querySelector('[data-action="close-dialog"].wide').focus();
    },
    "leave-team": async (control, action) => {
      const game = state.calendar.games.find(g => g.date === state.selected);
      const team = state.calendar.teams.find(t => t.game_id === game.id && t.memberIds.includes(schedulingMember().id));
      if (!team) return;
      openDialog(actingForMember() ? `Dissolve ${esc(schedulingMember().name)}’s team?` : "Leave your team?", `<p>This dissolves the team. Both pairs will remain registered and become available to form new teams.</p><form id="leave-team-form" data-game="${game.id}" data-team="${esc(team.id)}"><p class="form-error" role="alert"></p><button type="submit" class="primary wide">Yes, leave team</button>${button("Keep team", "close-dialog", "quiet wide")}</form>`);
      dialog.querySelector('[data-action="close-dialog"].wide').focus();
    },
  };
  ACTIONS["about"] = ACTIONS["home"];
  ACTIONS["help"] = ACTIONS["home"];
  ACTIONS["login"] = ACTIONS["home"];
  ACTIONS["documents"] = ACTIONS["home"];
  ACTIONS["calendar"] = ACTIONS["home"];
  ACTIONS["profile"] = ACTIONS["home"];
  ACTIONS["roster"] = ACTIONS["home"];
  ACTIONS["edit-document"] = ACTIONS["upload-document"];
  ACTIONS["delete-document"] = ACTIONS["upload-document"];
  ACTIONS["download-document"] = ACTIONS["open-document"];
  ACTIONS["next"] = ACTIONS["previous"];
  ACTIONS["today"] = ACTIONS["previous"];
  ACTIONS["retry"] = ACTIONS["previous"];
  ACTIONS["delete-game"] = ACTIONS["edit-game"];
  ACTIONS["roster-edit-details"] = ACTIONS["roster-act-for"];
  ACTIONS["own-date-jump"] = ACTIONS["wildcard-jump"];
  document.addEventListener("click", async (event) => {
    state.shiftKey = event.shiftKey;
    if (state.schedulingPending) { event.preventDefault(); return; }
    const date = event.target.closest("[data-date]");
    if (date) {
      if (document.querySelector("#calendar-content")?.getAttribute?.("aria-busy") === "true") return;
      state.selected = date.dataset.date; state.partnerPrefill = null; drawCalendar();
      if (isPhone()) scrollToPane(app.querySelector(".dance-card"));
      else app.querySelector(`.calendar-grid [data-date="${state.selected}"]`).focus({ preventScroll: true });
      return;
    }
    const control = event.target.closest("[data-action]");
    if (!control || control.disabled) return;
    const action = control.dataset.action;
    try {
      const handler = ACTIONS[action.startsWith("preview-") ? "preview" : action];
      if (handler) await handler(control, action);
    } catch (error) { toast(error.message); }
    finally { if (control.isConnected) control.disabled = false; }
  });
  document.addEventListener("submit", async (event) => {
    event.preventDefault(); const form = event.target, submit = form.querySelector('[type="submit"]');
    if (!submit || submit.disabled) return;
    if (state.schedulingPending) return;
    const fields = Object.fromEntries(new FormData(form));
    if (form.elements?.guestsAllowed) fields.guestsAllowed = form.elements.guestsAllowed.checked;
    if (form.elements?.online) fields.online = form.elements.online.checked;
    const error = form.querySelector(".form-error");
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
        await documentsScreen.submit(form, fields, submit);
        return;
      }
      if (form.id === "slide-form") { await slidesScreen.submit(form, fields, submit); return; }
      if (form.id === "about-form") {
        const result = await api("/about", "POST", { text: fields.text });
        state.aboutText = result.text; dialog.close(); await showAboutText(); toast("About text saved.");
        return;
      }
      if (form.id === "email-opt-out-form") {
        await api("/email/opt-out", "POST", { token: form.dataset.token });
        location.hash = "#email-opted-out";
        return;
      }
      if (["member-form", "role-select-form", "role-confirm-form", "guest-select-form", "guest-confirm-form", "reactivate-select-form", "reactivate-confirm-form", "deactivate-select-form", "deactivate-confirm-form"].includes(form.id)) { await accountsScreen.submit(form, fields, submit); return; }
      if (form.id.startsWith("profile-")) { await profileScreen.submit(form, fields, submit); return; }
      if (form.id === "register-form") {
        if (!fields.partner && state.calendar.entries.some(e => e.game_id === Number(form.dataset.game) && e.member_id === schedulingMember().id))
          throw new Error("Choose a partner, or leave your existing registration as it is.");
        await api(`/games/${form.dataset.game}/entry`, "POST", { partnerId: fields.partner ? Number(fields.partner) : null, ...schedulingFields(form.dataset.game) });
        await loadCalendar();
        returnToPaneList();
        if (actingName) toast(`Registration saved for ${actingName}.`);
        else if (fields.partner && partnerWildcardType(Number(fields.partner)) === "guest") toast("You’re playing with a guest.");
        else if (fields.partner && partnerWildcardType(Number(fields.partner)) === "standby") toast("You’re on standby for this game.");
        else if (fields.partner && partnerWildcardType(Number(fields.partner)) === "unavailable") toast("You’re marked unavailable for this game.");
        else if (fields.partner && partnerWildcardType(Number(fields.partner)) === "director") toast("You’re assigned to direct this game.");
        else toast(fields.partner ? "Partnership registered for both players." : "You’re registered and looking for a partner.");
      }
      if (form.id === "cancel-form") { await api(`/games/${form.dataset.game}/entry`, "DELETE", schedulingFields(form.dataset.game)); dialog.close(); await loadCalendar(); returnToPaneList(); toast(actingName ? `Registration cancelled for ${actingName}.` : "Your registration has been cancelled."); }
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
        state.pane.edit = null;
        if (dialog.open) dialog.close();
        // Edited from a two-pane view: stay there rather than jumping to the calendar.
        if (paneView()) {
          // Stay in the two-pane view; the pane follows the game if its date changed.
          if (deleting) state.pane.date = state.selected = null;
          else { state.month = result.date.slice(0, 7); state.pane.date = state.selected = result.date; }
        } else {
          state.view = null;
          if (!deleting) { state.month = result.date.slice(0, 7); state.selected = result.date; }
          else state.selected = null;
        }
        await loadCalendar();
        if (!deleting && paneView()?.edit) await manageGame("edit-game");
        toast(deleting ? "Game deleted, including its registrations and teams." : "Game saved. Registrations and teams have been preserved.");
      }
    } catch (err) {
      if (form.id === "document-form" || form.id === "delete-document-form") documentsScreen?.settle(form, submit);
      if (scheduling) {
        // Refresh stale availability after a conflict instead of leaving invalid options.
        if (dialog.open) dialog.close();
        if (state.user) await loadCalendar();
        toast(err.message);
      } else if (form.id === "deactivate-confirm-form" && state.user) {
        try { await accountsScreen.review(Number(form.dataset.member)); }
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
      accountsScreen?.settle(form, submit);
      slidesScreen?.settle(form, submit);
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
    if (!document.hidden && state.user && location.hash === "#documents" && !dialog.open && !documentsScreen?.isViewOpen()) void documentsScreen?.load();
  }
  async function restoreRememberedSession() {
    const revision = authRevision;
    try {
      if (!state.config) state.config = await api("/config");
      if (!state.config.rememberDevice) return;
      const result = await api("/session", "GET", undefined, "json", true);
      if (revision !== authRevision || state.user || !result.remembered) return;
      acceptIdentity(result);
      if (!location.hash || location.hash === "#login") openView(startView());
      else route();
    } catch {
      // Missing/expired cookies and offline startup leave normal sign-in available.
      // No credential is copied into browser storage or a URL.
    }
  }
  // Page modules (print, roster, documents, profile, panels) are fetched on first use. The release stamp keeps a new release from being served from cache.
  const importModule = file => import(new URL(`./${file}?v=${FRONTEND_VERSION.split("+")[1]}`, document.baseURI).href);
  // Every member screen is a module loaded the first time it is opened. showScreen loads it, then calls `call` (render by default)
  // only if the same person is still on the same page; if the module cannot be loaded it shows `failure` instead.
  async function showScreen({ load, when, failure, call = "render", args = [] }) {
    const identity = sessionIdentity(), current = () => sessionIdentity() === identity && (typeof when === "string" ? location.hash === when : when.test(location.hash));
    let screen;
    try { screen = await load(); }
    catch { if (current()) app.innerHTML = failure(); return; }
    if (current()) void screen[call](...args);
  }
  const failureScreen = (text, mainClass, headerClass) => () => (headerClass
    ? header(`<span class="identity">${esc(state.user.name)}</span>${viewControl()}${button("Log out", "logout", "quiet")}`, false, headerClass) : "") +
    `<main class="${mainClass}"><p class="form-error" role="alert">${text}</p></main>`;
  // The Accounts page lives in accounts.mjs and is loaded the first time an administrator uses it.
  let accountsScreen = null;
  const loadAccounts = async () => accountsScreen ||= (await importModule("accounts.mjs"))
    .createAccounts({ state, app, api, esc, button, header, viewControl, dialog, openDialog, toast, loadViewWildcards, loadCalendar, clearIdentity });
  async function renderAccounts() {
    const identity = sessionIdentity();
    try { await loadAccounts(); }
    catch {
      if (sessionIdentity() === identity && location.hash === "#members")
        app.innerHTML = header(`<span class="identity">${esc(state.user.name)}</span>${viewControl()}${button("Log out", "logout", "quiet")}`, false, "members-header") +
          '<main class="profile-page members-page"><p class="form-error" role="alert">Accounts could not be loaded. Reload the page and try again.</p></main>';
      return;
    }
    if (sessionIdentity() === identity && location.hash === "#members") accountsScreen.render();
  }
  // The Add member and Deactivate buttons on the Accounts page.
  async function accountsAction(run) {
    try { run(await loadAccounts()); } catch { toast("Accounts could not be loaded. Reload the page and try again."); }
  }
  // The guest pages (inviting, registering, a guest's own dates) live in guests-page.mjs and are loaded when first needed.
  let guestsScreen = null;
  const renderGuestPage = (name, argument) => showScreen({ when: location.hash, call: name, args: [argument], failure: failureScreen("This page could not be loaded. Reload the page and try again.", "profile-page members-page"),
    load: async () => guestsScreen ||= (await importModule("guests-page.mjs")).createGuests({ state, app, api, esc, button, header, viewControl, loadViewWildcards, toast, enter }) });
  // The Convention cards pages live in cards-page.mjs and are loaded the first time they are opened.
  let cardsScreen = null;
  // A small "Card" link beside a pair whose convention card both partners can edit (the most recently changed one).
  const cardLink = (a, b) => {
    const has = (card, id) => card.ownerId === id || card.editors.some(e => e.id === id);
    const card = (state.cards || []).find(c => has(c, a) && has(c, b));
    return card ? ` <a class="card-link" href="#cards/${card.id}" aria-label="Convention card of ${esc(card.name)}">Card</a>` : "";
  };
  async function loadCards() {
    try { state.cards = (await api("/convention-cards", "GET", undefined, "json", true)).cards; } catch { state.cards = state.cards || []; }
    if (state.user && location.hash === "#calendar" && state.calendar && document.querySelector("#calendar-content")) drawCalendar();
  }
  const renderCards = () => showScreen({ when: /^#cards/, failure: failureScreen("Convention cards could not be loaded. Reload the page and try again.", "profile-page members-page"),
    load: async () => cardsScreen ||= (await importModule("cards-page.mjs")).createCards({ state, app, api, esc, button, header, viewControl, loadViewWildcards, loadCards, toast }) });
  // The Slideshow editing page (administrators) lives in slides-page.mjs and is loaded the first time it is opened.
  let slidesScreen = null;
  const renderSlideshow = () => showScreen({ when: "#slideshow/edit", failure: failureScreen("The slideshow page could not be loaded. Reload the page and try again.", "profile-page members-page"),
    load: async () => slidesScreen ||= (await importModule("slides-page.mjs")).createSlides({ state, app, api, esc, button, header, viewControl, loadViewWildcards, dialog, openDialog, toast }) });
  // The Reports page (administrators) lives in reports-page.mjs and is loaded the first time it is opened.
  let reportsScreen = null;
  const renderReports = () => showScreen({ when: "#reports", failure: failureScreen("Reports could not be loaded. Reload the page and try again.", "profile-page members-page", "members-header"),
    load: async () => reportsScreen ||= (await importModule("reports-page.mjs")).createReports({ state, app, api, esc, button, header, viewControl, loadViewWildcards }) });
  // The Profile page lives in profile-page.mjs and is loaded the first time it is opened.
  let profileScreen = null;
  const renderProfile = () => showScreen({ when: "#profile", failure: failureScreen("Profile could not be loaded. Reload the page and try again.", "profile-page", "profile-header"),
    load: async () => profileScreen ||= (await importModule("profile-page.mjs")).createProfile({ state, app, api, esc, button, header, viewControl, viewList, optionList, sessionIdentity, actingForMember, drawActingControls, loadViewWildcards, toast, passwordChanged }) });
  // After members change their own password every device is signed out; return to the sign-in page.
  function passwordChanged() {
    clearIdentity();
    state.month = null; state.selected = null; state.generation++;
    clearTimeout(toastTimer);
    document.querySelector("#toast").classList.remove("visible");
    document.querySelector("#toast").textContent = "";
    state.loginNotice = "Password changed. Please sign in with your new password.";
    location.hash = "#login";
  }
  // The Documents page lives in documents.mjs and is loaded the first time it is opened.
  const renderDocuments = () => showScreen({ when: "#documents", failure: failureScreen("Documents could not be loaded. Reload the page and try again.", "documents-page", "documents-header"),
    load: async () => documentsScreen ||= (await importModule("documents.mjs")).createDocuments({ state, app, api, esc, button, header, viewControl, sessionIdentity, dateLabel, loadViewWildcards, dialog, openDialog, toast, route }) });
  // The Roster page lives in roster.mjs and is loaded the first time it is opened.
  let rosterScreen = null;
  const renderRoster = () => showScreen({ when: "#roster", failure: failureScreen("The roster could not be loaded. Reload the page and try again.", "roster-page", "roster-header"),
    load: async () => rosterScreen ||= (await importModule("roster.mjs")).createRoster({ state, app, api, esc, button, header, viewControl, sessionIdentity, isPhone, scrollToPane, loadViewWildcards }) });
  // The Partnership map lives in network-page.mjs and is loaded the first time it is opened.
  let networkScreen = null;
  const renderNetwork = () => showScreen({ when: "#network", failure: failureScreen("The partnership map could not be loaded. Reload the page and try again.", "profile-page members-page", "members-header"),
    load: async () => networkScreen ||= (await importModule("network-page.mjs")).createNetwork({ state, app, api, esc, button, header, viewControl, loadViewWildcards }) });
  window.addEventListener("pagehide", clearDocumentUrls);
  route();
})();
