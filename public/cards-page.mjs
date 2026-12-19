// The Convention cards pages: the list of every card (#cards) and one card in the editor (#cards/<id>).
// The editor itself is built from bridge-craftwork/convention-card (card-build/, served from /card/) and runs in a frame
// that shares this page's sign-in by message (see bridge below).
// Loaded by app.js the first time someone opens Convention cards.
export function createCards(host) {
  const { state, app, api, esc, button, header, viewControl, loadViewWildcards, loadCards, toast } = host;
  const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric" });
  let roster = null, cards = [], busy = false;
  // Bridge: the editor frame asks this page to make its requests (see card-build/src/host.js). Only our own frame is answered.
  window.addEventListener("message", async event => {
    const frame = document.querySelector("iframe.card-frame");
    const m = event.data;
    if (!frame || event.source !== frame.contentWindow || !m || m.cabc !== true || !state.user) return;
    const reply = message => event.source.postMessage(message, "*");
    if (m.cc === "hello") reply({ cc: "init", user: { id: state.user.id, firstName: state.user.name.split(" ")[0] } });
    else if (m.cc === "close") location.hash = "#cards";
    else if (m.cc === "api" && typeof m.route === "string" && m.route.startsWith("/convention-cards")) {
      try { reply({ cc: "result", id: m.id, ok: true, data: await api(m.route, m.method, m.body, "json", true) }); }
      catch (error) { reply({ cc: "result", id: m.id, ok: false, error: { message: error.message, status: error.status, data: error.data } }); }
    }
  });
  const shell = (body, title = "Convention cards") => {
    document.title = `${title} | Chinese American Bridge Club`;
    app.innerHTML = header(`<span class="identity">${esc(state.user.name)}</span>${viewControl()}${button("Log out", "logout", "quiet")}`, false, "members-header") +
      `<main class="profile-page members-page cards-page">${body}</main>`;
  };
  const current = () => location.hash.slice(1);
  const onPage = () => current() === "cards" || current().startsWith("cards/");
  async function members() {
    if (roster) return roster;
    roster = (await api("/roster")).members.filter(m => m.id !== state.user.id);
    return roster;
  }
  const options = (list, none) => `<option value="">${none}</option>` + list.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join("");
  const who = card => `Owner ${esc(card.ownerName)}${card.editors.length ? ` · also plays it: ${card.editors.map(e => esc(e.name)).join(", ")}` : ""}`;
  const updated = card => `Updated ${esc(day.format(new Date(card.updatedAt)))}${card.updatedByName ? ` by ${esc(card.updatedByName)}` : ""}`;

  // The card is named for the owner and the partner who plays it; the form shows the name it will get.
  function previewName(box) {
    const select = box.querySelector("[data-cc-partner]"), note = box.querySelector("[data-cc-preview]");
    if (!select || !note) return;
    const partner = select.selectedOptions[0]?.value ? select.selectedOptions[0].textContent : "";
    note.textContent = `Card name: ${partner ? `${state.user.name} and ${partner}` : state.user.name}`;
  }
  app.addEventListener("change", event => { if (event.target.matches?.("[data-cc-partner]")) { const box = event.target.closest("details"); if (box) previewName(box); } });

  async function renderList() {
    shell('<p class="small-note" role="status">Loading convention cards…</p>');
    void loadViewWildcards();
    let list;
    try { [cards, list] = [(await api("/convention-cards")).cards, await members()]; }
    catch (error) { if (onPage()) shell(`<p class="form-error" role="alert">${esc(error.message || "Convention cards could not be loaded.")}</p>`); return; }
    if (!onPage() || current() !== "cards") return;
    state.cards = cards;
    const mine = cards.filter(card => card.role !== "viewer");   // the list holds your own cards; anyone's card opens from its pair on a dance card
    const items = mine.map(card => `<li class="cc-card" data-cc-card="${card.id}">
      <div class="cc-info"><h2><a href="#cards/${card.id}">${esc(card.name)}</a></h2>
        <p class="small-note">${who(card)}</p><p class="small-note">${updated(card)}</p></div>
      <p class="cc-buttons"><a class="button quiet small" href="#cards/${card.id}">${card.canEdit ? "Open" : "View"}</a>${card.canManage ? `<button type="button" class="quiet small danger" data-cc="delete" data-card="${card.id}">Delete</button>` : ""}</p>
      <details class="cc-new cc-dup" data-cc-dup data-copy="${card.id}"><summary>Duplicate card</summary><div class="cc-new-body">
        <label>Partner who plays the copy<select data-cc-partner>${options(list, "No partner yet")}</select></label>
        <p class="small-note" data-cc-preview></p>
        <p class="small-note">The new card starts as a copy of this one, with the new names on it.</p>
        <p class="form-error" role="alert" data-cc-error></p>
        <p class="cc-form-buttons"><button type="button" class="primary" data-cc="create">Create copy</button> <button type="button" class="quiet" data-cc="cancel">Cancel</button></p></div></details></li>`).join("");
    shell(`<div class="profile-heading"><p class="eyebrow">Members</p><h1>Convention cards</h1></div>
      <p class="small-note">Your cards: the ones you own or play with a partner. Other pairs' cards open from the pair on a dance card.</p>
      <details class="cc-new" data-cc-new><summary>New card</summary><div class="cc-new-body">
        <label>Partner who plays this card<select data-cc-partner>${options(list, "No partner yet")}</select></label>
        <p class="small-note" data-cc-preview></p>
        <p class="small-note">The new card starts from a standard 2/1 card. Change it in the editor.</p>
        <p class="form-error" role="alert" data-cc-error></p>
        <p class="cc-form-buttons"><button type="button" class="primary" data-cc="create">Create card</button> <button type="button" class="quiet" data-cc="cancel">Cancel</button></p></div></details>
      ${mine.length ? `<ul class="cc-list">${items}</ul>` : '<p class="small-note">You have no convention cards yet. Create one with your partner above.</p>'}`);
    app.querySelectorAll("details.cc-new").forEach(previewName);
  }

  // The editor page is fetched and shown through srcdoc rather than as a separate address: hosts that only allow
  // their own pages in a frame (the Perplexity preview does) refuse a nested address, and srcdoc needs no request.
  async function openEditor(id) {
    const frame = document.querySelector("iframe.card-frame");
    try {
      const url = new URL("./card/index.html", location.href);
      const response = await fetch(url);
      if (!response.ok) throw new Error("status " + response.status);
      const html = (await response.text()).replace("<html", `<html data-card="${String(id).replace(/\D/g, "")}"`).replace("<head>", `<head><base href="${url.href.replace(/[^/]*$/, "")}">`);
      if (frame?.isConnected) frame.srcdoc = html;
    } catch { if (frame?.isConnected) frame.insertAdjacentHTML("beforebegin", '<p class="form-error" role="alert">The card editor could not be loaded.</p>'); }
  }

  async function renderCard(id) {
    shell('<p class="small-note" role="status">Loading the convention card…</p>');
    void loadViewWildcards();
    let card, list;
    try { [card, list] = [(await api(`/convention-cards/${id}`)).card, await members()]; }
    catch (error) { if (onPage()) shell(`<p class="form-error" role="alert">${esc(error.message || "The convention card could not be loaded.")}</p><p><a class="button quiet" href="#cards">All convention cards</a></p>`); return; }
    if (current() !== `cards/${id}`) return;
    const editorRows = card.editors.map(e => `<li>${esc(e.name)}${card.canManage ? ` <button type="button" class="quiet small" data-cc="remove-editor" data-member="${e.id}" aria-label="Remove ${esc(e.name)} from this card">Remove</button>` : ""}</li>`).join("");
    const addable = list.filter(m => m.id !== card.ownerId && !card.editors.some(e => e.id === m.id));
    shell(`<p><a href="#cards" class="cc-back">← My convention cards</a></p>
      <div class="cc-head"><h1>${esc(card.name)}</h1>
        <p class="small-note">Owner ${esc(card.ownerName)}. ${card.canEdit ? "You play this card, so you can edit it." : "You can read this card; only the owner and the partners who play it can change it."}</p></div>
      <details class="cc-share"${card.canManage && !card.editors.length ? " open" : ""}><summary>Who plays this card${card.editors.length ? ` (${card.editors.length + 1})` : ""}</summary>
        <ul class="cc-editors"><li>${esc(card.ownerName)} (owner, plays this card)</li>${editorRows}</ul>
        ${card.canManage ? `<p class="cc-add"><select data-cc-partner aria-label="Partner who plays this card">${options(addable, "Select a partner who plays this card…")}</select> <button type="button" class="quiet small" data-cc="add-editor">Add partner</button></p>
        <p class="form-error" role="alert" data-cc-error></p>` : ""}
      </details>
      <iframe class="card-frame" title="Convention card editor"></iframe>`, card.name);
    void openEditor(card.id);
    state.cardOpen = card;
  }

  async function act(control) {
    if (busy) return; busy = true; control.disabled = true;
    const error = message => { const box = app.querySelector("[data-cc-error]"); if (box) box.textContent = message; };
    try {
      const name = control.dataset.cc, box = control.closest("details"), select = (box || app).querySelector("[data-cc-partner]");
      if (name === "create") {
        const source = Number(box?.dataset.copy) || undefined;
        const result = await api("/convention-cards", "POST", { editorIds: select.value ? [Number(select.value)] : [], ...(source ? { copyFrom: source } : {}) });
        await loadCards(); location.hash = `#cards/${result.card.id}`;
      } else if (name === "cancel") {
        select.value = ""; box.open = false; box.querySelector("[data-cc-error]").textContent = "";
        previewName(box);
      } else if (name === "delete") {
        const card = cards.find(c => c.id === Number(control.dataset.card));
        if (!card || !confirm(`Delete “${card.name}”? It is removed for everyone who uses it.`)) return;
        await api(`/convention-cards/${card.id}`, "DELETE", {}); await loadCards(); toast("Convention card deleted."); await renderList();
      } else if (name === "add-editor" || name === "remove-editor") {
        const card = state.cardOpen;
        const ids = card.editors.map(e => e.id).filter(id => name !== "remove-editor" || id !== Number(control.dataset.member));
        if (name === "add-editor") { if (!select.value) return error("Select a partner first."); ids.push(Number(select.value)); }
        await api(`/convention-cards/${card.id}/editors`, "PUT", { editorIds: ids }); await loadCards();
        toast("Partners saved."); await renderCard(card.id);
      }
    } catch (e) { const box = (control.closest("details") || app).querySelector("[data-cc-error]"); if (box) box.textContent = e.message; else toast(e.message); }
    finally { busy = false; if (control.isConnected) control.disabled = false; }
  }
  app.addEventListener("click", event => { const control = event.target.closest?.("[data-cc]"); if (control) { event.preventDefault(); void act(control); } });

  function render() {
    const id = /^cards\/(\d+)$/.exec(current())?.[1];
    if (id) return renderCard(id);
    if (current() !== "cards") { location.hash = "#cards"; return; }
    return renderList();
  }
  return { render };
}
