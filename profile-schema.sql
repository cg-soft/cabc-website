-- Append-only record of administrator changes made on behalf of a member.
-- Detail names the fields changed, never their values or any password.
CREATE TABLE IF NOT EXISTS profile_audit (
  id INTEGER PRIMARY KEY,
  created_at TEXT NOT NULL,
  actor_id INTEGER NOT NULL,
  actor_name TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  target_name TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('contact-details','email-preferences','password-reset')),
  detail TEXT NOT NULL DEFAULT ''
);
