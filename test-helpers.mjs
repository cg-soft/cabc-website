// Shared setup for the API tests: a listening preview server over a test database, a sign-in helper and cleanup.
import { once } from "node:events";
import { rmSync } from "node:fs";
import { createApp } from "./server.mjs";

// Starts the app on a free local port against `db`. Options are passed to createApp (preview mode at a fixed date by default).
export async function startServer(db, options = { preview: true, previewToday: "2026-10-24" }) {
  const server = createApp({ db, ...options });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  return server;
}
export const baseUrl = server => `http://127.0.0.1:${server.address().port}`;

// Returns login(email) which signs in with the shared test password and gives back the bearer token.
export const loginWith = (base, password) => async email =>
  (await (await fetch(`${base}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) })).json()).token;

// Closes whatever a test opened, in the right order; any part may be missing if setup failed early.
export async function cleanup({ server, db, directory }) {
  server?.closeAllConnections?.();
  await new Promise(resolve => server ? server.close(resolve) : resolve());
  db?.close();
  if (directory) rmSync(directory, { recursive: true, force: true });
}
