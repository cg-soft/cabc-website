// The Slideshow page (administrators): add, edit, reorder, hide and delete the pictures on the public homepage.
// Loaded by app.js the first time an administrator opens Slideshow.
// Pictures are resized and re-encoded in the browser (WebP, or JPEG where WebP is unavailable) before upload,
// which also removes any location data stored in the original photo.
const WIDE_EDGE = 2000, PHONE_EDGE = 1600, LIMIT = 1_400_000;

async function loadBitmap(file) {
  try { return await createImageBitmap(file); } catch { /* fall back to an image element */ }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error("This file is not a picture the browser can read. Choose a JPEG, PNG or WebP picture.")); img.src = url; });
  } finally { URL.revokeObjectURL(url); }
}
const toBlob = (canvas, type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality));
const toBase64 = blob => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(",")[1]); reader.onerror = () => reject(new Error("The picture could not be read.")); reader.readAsDataURL(blob); });
// Returns the picture as base64, no larger than the server accepts.
export async function preparePicture(file, longestEdge) {
  if (file.size > 30 * 1024 * 1024) throw new Error("This picture is larger than 30 MB. Choose a smaller one.");
  const bitmap = await loadBitmap(file);
  const width = bitmap.width || bitmap.naturalWidth, height = bitmap.height || bitmap.naturalHeight;
  let scale = Math.min(1, longestEdge / Math.max(width, height));
  for (let attempt = 0; attempt < 5; attempt++, scale *= 0.85) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale)); canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const [type, quality] of [["image/webp", 0.86], ["image/webp", 0.74], ["image/jpeg", 0.86], ["image/jpeg", 0.74]]) {
      const blob = await toBlob(canvas, type, quality);
      if (blob && blob.type === type && blob.size <= LIMIT) return toBase64(blob);
    }
  }
  throw new Error("This picture could not be made small enough. Choose a smaller one.");
}

export function createSlides(host) {
  const { state, app, api, esc, button, header, viewControl, loadViewWildcards, dialog, openDialog, toast } = host;
  let slides = [], max = 12, urls = [];
  const clearUrls = () => { for (const url of urls) URL.revokeObjectURL(url); urls = []; };
  const shell = body => {
    document.title = "Slideshow | Chinese American Bridge Club";
    app.innerHTML = header(`<span class="identity">${esc(state.user.name)}</span>${viewControl()}${button("Log out", "logout", "quiet")}`, false, "members-header") +
      `<main class="profile-page members-page slides-page"><div class="profile-heading"><p class="eyebrow">Administrators</p><h1>Slideshow</h1></div>${body}</main>`;
  };
  const small = (label, action, id, disabled = false) => `<button type="button" class="quiet small" data-action="${action}" data-slide="${id}"${disabled ? " disabled" : ""}>${label}</button>`;
  async function thumbnail(slide, part) {
    // Pictures are fetched with the page's sign-in so hidden slides can be previewed too.
    try { const url = URL.createObjectURL(await api(`/slides/${slide.id}/${part}?v=${slide.revision}`, "GET", undefined, "blob")); urls.push(url); return url; } catch { return ""; }
  }
  async function draw() {
    clearUrls();
    const cards = await Promise.all(slides.map(async (s, i) => {
      const [wide, phone] = await Promise.all([thumbnail(s, "image"), s.hasPortrait ? thumbnail(s, "portrait") : ""]);
      return `<li class="slide-card${s.active ? "" : " slide-hidden"}" data-slide-card="${s.id}">
        <div class="slide-thumbs"><img src="${wide}" alt="${esc(s.alt)}">${phone ? `<img class="slide-thumb-phone" src="${phone}" alt="Phone version of this picture">` : ""}</div>
        <div class="slide-info"><p><strong>${esc(s.caption || "No caption")}</strong>${s.active ? "" : ' <span class="slide-badge">Hidden</span>'}</p>
          <p class="small-note">${i + 1} of ${slides.length} · ${s.hasPortrait ? "Has a phone version" : "No phone version"} · ${s.contain ? "Whole picture shown" : "Fills the screen"}</p>
          <p class="slide-buttons">${small("Move up", "slide-up", s.id, i === 0)}${small("Move down", "slide-down", s.id, i === slides.length - 1)}${small("Edit", "slide-edit", s.id)}${small(s.active ? "Hide" : "Unhide", "slide-toggle", s.id)}${small("Delete", "slide-delete", s.id)}</p></div></li>`;
    }));
    shell(`<section class="profile-section"><h2>Homepage pictures</h2><p class="small-note">These pictures rotate on the public homepage, in this order. Add a separate phone picture for a tall crop on iPhones. ${slides.length} of ${max} used.</p>
      ${button("Add a slide", "slide-add", "primary")} ${button("Show", "show-slideshow", "quiet")}</section>
      ${slides.length ? `<ol class="slide-list">${cards.join("")}</ol>` : '<p class="small-note">No slides are saved, so the homepage shows the built-in pictures. Add a slide to replace them.</p>'}`);
    void loadViewWildcards();
  }
  async function load() {
    const userId = state.user?.id;
    try {
      const result = await api("/slides?all=1");
      if (state.user?.id !== userId || location.hash !== "#slideshow/edit") return;
      slides = result.slides; max = result.max; state.slides = undefined; await draw();
    } catch (error) {
      if (state.user?.id === userId && location.hash === "#slideshow/edit") shell(`<p class="form-error" role="alert">${esc(error.message || "The slideshow could not be loaded.")}</p>`);
    }
  }
  function render() { shell('<p class="small-note" role="status">Loading slides…</p>'); void load(); }
  const find = id => slides.find(s => s.id === Number(id));
  function form(slide) {
    const editing = !!slide;
    openDialog(editing ? "Edit slide" : "Add a slide", `<form id="slide-form" ${editing ? `data-slide="${slide.id}" data-revision="${slide.revision}"` : ""}>
      <label>${editing ? "Replace the wide picture (optional)" : "Wide picture"}<input type="file" name="image" accept="image/*" ${editing ? "" : "required"}></label>
      <label>${editing && slide.hasPortrait ? "Replace the phone picture (optional)" : "Phone picture (optional, tall)"}<input type="file" name="portrait" accept="image/*"></label>
      ${editing && slide.hasPortrait ? '<label class="remember-device"><input type="checkbox" name="removePortrait"><span>Remove the phone picture</span></label>' : ""}
      <p class="small-note">The wide picture is used on computers. The phone picture is used on tall, narrow screens such as an iPhone held upright. Pictures are resized automatically.</p>
      <label>Caption (shown at the bottom, optional)<input name="caption" maxlength="120" value="${editing ? esc(slide.caption) : ""}" autocomplete="off"></label>
      <label>Describe the picture for screen readers<textarea name="alt" rows="3" maxlength="400" required>${editing ? esc(slide.alt) : ""}</textarea></label>
      <label class="remember-device"><input type="checkbox" name="contain"${editing && slide.contain ? " checked" : ""}><span>Show the whole picture without cropping (best for collages)</span></label>
      <p class="form-error" role="alert"></p><button type="submit" class="primary wide">${editing ? "Save changes" : "Add slide"}</button>${button("Cancel", "close-dialog", "quiet wide")}</form>`);
  }
  async function submit(formElement, fields, submitButton) {
    const editing = !!formElement.dataset.slide;
    submitButton.textContent = "Preparing pictures…";
    const body = { caption: fields.caption || "", alt: fields.alt, contain: formElement.elements.contain.checked };
    if (fields.image?.size) body.image = await preparePicture(fields.image, WIDE_EDGE);
    if (fields.portrait?.size) body.portrait = await preparePicture(fields.portrait, PHONE_EDGE);
    submitButton.textContent = "Saving…";
    if (editing) {
      if (formElement.elements.removePortrait?.checked && !body.portrait) body.removePortrait = true;
      await api(`/slides/${formElement.dataset.slide}`, "PATCH", { ...body, revision: Number(formElement.dataset.revision) });
    } else await api("/slides", "POST", body);
    dialog.close(); await load(); toast(editing ? "Slide saved." : "Slide added.");
  }
  function settle(formElement, submitButton) {
    if (formElement.id === "slide-form" && submitButton.isConnected) submitButton.textContent = formElement.dataset.slide ? "Save changes" : "Add slide";
  }
  async function move(id, step) {
    const index = slides.findIndex(s => s.id === Number(id)), target = index + step;
    if (index < 0 || target < 0 || target >= slides.length) return;
    const ids = slides.map(s => s.id); [ids[index], ids[target]] = [ids[target], ids[index]];
    await api("/slides/order", "POST", { ids }); await load();
  }
  async function action(name, control) {
    const slide = find(control.dataset.slide);
    if (name === "slide-add") return form(null);
    if (!slide) return;
    if (name === "slide-edit") return form(slide);
    if (name === "slide-up") return move(slide.id, -1);
    if (name === "slide-down") return move(slide.id, 1);
    if (name === "slide-toggle") { await api(`/slides/${slide.id}`, "PATCH", { revision: slide.revision, active: !slide.active }); await load(); toast(slide.active ? "Slide hidden from the homepage." : "Slide shown on the homepage."); return; }
    if (name === "slide-delete") {
      if (!confirm(`Delete this slide${slide.caption ? ` (“${slide.caption}”)` : ""}? The picture is removed permanently.`)) return;
      await api(`/slides/${slide.id}`, "DELETE", { revision: slide.revision }); await load(); toast("Slide deleted.");
    }
  }
  return { render, submit, settle, action };
}
