// The Documents page: the members' PDF library, the in-page reader, downloads, and the administrator upload, edit and delete forms.
// Loaded by app.js the first time someone opens Documents. The page gives it what it needs through `host`.
export function createDocuments(host) {
  const { state, app, api, esc, button, header, viewControl, sessionIdentity, dateLabel, loadViewWildcards } = host;
  const documentUrls = new Set();
  let activeDocumentViewer = null, documentViewOpen = false, documentOpenRevision = 0;
  function clear() {
    documentOpenRevision++; documentViewOpen = false;
    activeDocumentViewer?.destroy(); activeDocumentViewer = null;
    for (const url of documentUrls) URL.revokeObjectURL(url);
    documentUrls.clear();
  }

  function render() {
    document.title = "Documents | Chinese American Bridge Club";
    app.innerHTML = header(`<span class="identity">${esc(state.user.name)}</span>${viewControl()}${button("Log out", "logout", "quiet")}`, false, "documents-header") +
      `<main class="documents-page"><div class="documents-heading"><div><p class="eyebrow">Members’ library</p><h1>Documents</h1><p>${state.user.role === "admin" ? "Manage private club PDFs and choose who can view them." : "Club documents shared with all active members."}</p></div>${state.user.role === "admin" ? button("Upload document", "upload-document", "primary") : ""}</div>
      ${state.config?.preview ? `<p class="preview-line">Fictional preview only. Do not upload private club documents here.</p>` : ""}
      <div id="documents-content" aria-live="polite"><p>Loading documents…</p></div>
      <p class="small-note">PDFs are available only while signed in. Downloaded copies cannot be recalled if access changes later.</p></main>`;
    void loadViewWildcards();
    void load();
  }
  async function load() {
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
    clear(); documentViewOpen = true;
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
        onClose: () => host.route(),
        onDownload: async () => { try { await downloadDocument(row); } catch (error) { if (current()) host.toast(error.message); } }
      });
    } catch {
      if (!current()) return;
      const status = container.querySelector('[role="status"]');
      status.setAttribute("role", "alert");
      status.textContent = "The PDF viewer could not load. Go back and try again, or use Download PDF. If this persists, ask the administrator to check the uploaded viewer files.";
    }
  }
  function editDocument(row) {
    host.openDialog(row ? "Edit or replace document" : "Upload document", `<form id="document-form" data-document="${row?.id || ""}" data-revision="${row?.revision || ""}" data-visibility="${row?.visibility || "admin"}">
      <label>Title<input name="title" required maxlength="120" value="${esc(row?.title || "")}"></label>
      <label>Description (optional)<textarea name="description" maxlength="1000" rows="3">${esc(row?.description || "")}</textarea></label>
      <label>Visibility<select name="visibility" aria-label="Document visibility"><option value="admin"${row?.visibility !== "members" ? " selected" : ""}>Administrators only</option><option value="members"${row?.visibility === "members" ? " selected" : ""}>All members</option></select></label>
      <label>${row ? "Replacement PDF (optional)" : "PDF file"}<input name="file" type="file" accept=".pdf,application/pdf"${row ? "" : " required"}></label>
      <p class="small-note">PDF only, up to 10 MB. ${row ? "Leave the file empty to keep the existing PDF. " : ""}Use trusted files without scripts, attachments or automatic actions.</p>
      <label class="remember-device"><input type="checkbox" name="confirmPublish" value="true"><span>I confirm this document may be viewed and downloaded by all active members. Required when publishing or replacing an all-member PDF.</span></label>
      <p class="small-note">Administrators only is the default for new uploads. Restricting visibility later cannot recall downloaded copies.</p>
      <p class="form-error" role="alert"></p><button class="primary wide" type="submit">Save document</button>${button("Cancel", "close-dialog", "quiet wide")}</form>`);
    host.dialog.querySelector('[name="title"]').focus();
  }

  // Administrator buttons on a document card: upload, edit or replace, and delete.
  function manage(action, control) {
    if (state.user?.role !== "admin") return;
    const row = state.documents?.find(document => document.id === Number(control.dataset.document));
    if (action !== "upload-document" && !row) return;
    if (action === "delete-document") {
      host.openDialog("Delete document?", `<p><strong>${esc(row.title)}</strong></p><p>This removes the document from the site for everyone. It cannot remove copies already downloaded or retained in backups.</p>
        <form id="delete-document-form" data-document="${row.id}" data-revision="${row.revision}"><p class="form-error" role="alert"></p><button type="submit" class="danger-primary wide">Yes, delete document</button>${button("Cancel", "close-dialog", "quiet wide")}</form>`);
      host.dialog.querySelector('[data-action="close-dialog"].wide').focus();
    } else editDocument(row);
    return;
  }
  // Open and Download buttons on a document card.
  async function openOrDownload(action, control) {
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
  // Submits the upload/edit form or the delete confirmation. Errors go back to the page's usual form handling.
  async function submit(form, fields, submitButton) {
    const submit = submitButton;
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
    host.dialog.dataset.memberPending = "true";
    form.querySelectorAll("input, textarea, select").forEach(control => { control.disabled = true; });
    host.dialog.querySelectorAll('[data-action="close-dialog"]').forEach(control => { control.disabled = true; });
    submit.textContent = deleting ? "Deleting…" : file ? "Uploading…" : "Saving…";
    if (deleting) await api(`/documents/${rowId}`, "DELETE", { revision: Number(form.dataset.revision), confirm: true });
    else if (file) await api(rowId ? `/documents/${rowId}/file` : "/documents", rowId ? "PUT" : "POST", file, "json", false,
      { "X-Document-Metadata": encodeURIComponent(JSON.stringify({ ...data, filename: file.name })) });
    else await api(`/documents/${rowId}`, "PATCH", data);
    if (identity !== sessionIdentity()) return;
    form.reset(); host.dialog.close();
    await load();
    host.toast(deleting ? "Document deleted." : "Document saved.");
    return;
  }
  // Puts the form back after a submit, whether it worked or not.
  function settle(form, submit) {
    delete host.dialog.dataset.memberPending;
    form.querySelectorAll("input, textarea, select").forEach(control => { control.disabled = false; });
    host.dialog.querySelectorAll('[data-action="close-dialog"]').forEach(control => { control.disabled = false; });
    if (submit.isConnected) submit.textContent = form.id === "delete-document-form" ? "Yes, delete document" : "Save document";
  }
  const isViewOpen = () => documentViewOpen;
  return { render, load, clear, manage, openOrDownload, submit, settle, isViewOpen };
}
