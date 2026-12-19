// The page around this frame (public/cards-page.mjs) owns the sign-in. The frame asks it to make each request by
// postMessage, so it works whether or not the two documents share an origin (a sandboxed host gives each its own).
const pending = new Map();
let counter = 0;
let resolveUser;
const userReady = new Promise(resolve => { resolveUser = resolve; });

window.addEventListener("message", event => {
  if (event.source !== window.parent) return;
  const m = event.data;
  if (!m || typeof m !== "object") return;
  if (m.cc === "init") resolveUser(m.user);
  if (m.cc === "result" && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id);
    pending.delete(m.id);
    if (m.ok) resolve(m.data);
    else reject(Object.assign(new Error(m.error?.message || "The request failed."), { status: m.error?.status, data: m.error?.data }));
  }
});

const send = message => window.parent.postMessage({ cabc: true, ...message }, "*");

export const host = {
  // Resolves with the signed-in member, or null when no page answers.
  user: () => { send({ cc: "hello" }); return Promise.race([userReady, new Promise(resolve => setTimeout(() => resolve(null), 4000))]); },
  api: (route, method, body) => new Promise((resolve, reject) => {
    const id = ++counter;
    pending.set(id, { resolve, reject });
    send({ cc: "api", id, route, method, body });
  }),
  closeEditor: () => send({ cc: "close" }),
};

// The card to open. The page around the frame puts it on the document (the frame has no address of its own);
// a plain address with #/card/<id> also works when the editor is opened directly.
export const cardId = () => document.documentElement.dataset.card || /^#\/card\/(.+)$/.exec(location.hash)?.[1] || "";
