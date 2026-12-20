// Network-first loader for the installed Home Screen app. It stores nothing: every page and file is
// checked with the server on each open, so a new release shows up without re-adding the app.
// Member data (the /api routes) never passes through here.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || request.headers.has("range")) return;
  if (url.pathname.includes("/api/")) return;
  event.respondWith(fetch(request, { cache: request.mode === "navigate" ? "no-store" : "no-cache" }));
});
