-- Complete database schema for a new installation (node manage.mjs init).
-- There are no incremental migrations; a change to this structure in a later
-- release adds a migration at that time and raises the schema version.
CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL COLLATE NOCASE,
  password TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('member','admin')),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  deactivated_at TEXT,
  deactivated_by INTEGER REFERENCES members(id),
  address TEXT,
  phone_home TEXT,
  phone_work TEXT,
  phone_cell TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  hash TEXT PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS games (
  id INTEGER PRIMARY KEY,
  date TEXT NOT NULL UNIQUE,
  time TEXT NOT NULL DEFAULT '11:30',
  name TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL DEFAULT 'pairs' CHECK(event_type IN ('pairs','teams')),
  acbl_game_type TEXT NOT NULL DEFAULT 'club-game' CHECK(acbl_game_type IN ('club-game','club-championship','club-appreciation','charity','stac','royal-stac','club-membership','junior-fund','educational-foundation','grass-roots-fund','international-fund','inter-club-championship','unit-championship','acbl-wide'))
);
CREATE TABLE IF NOT EXISTS entries (
  game_id INTEGER NOT NULL REFERENCES games(id),
  member_id INTEGER NOT NULL REFERENCES members(id),
  partner_id INTEGER REFERENCES members(id),
  PRIMARY KEY (game_id, member_id),
  CHECK (partner_id IS NULL OR partner_id <> member_id)
);
CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);

-- Additive team membership layer. A team contains four members of two reciprocal
-- entries pairs. The API inserts all four rows atomically after checking the pairs.
-- Unique date/member membership prevents simultaneous assignment to two teams.
CREATE TABLE IF NOT EXISTS team_members (
  game_id INTEGER NOT NULL,
  member_id INTEGER NOT NULL,
  team_id TEXT NOT NULL,
  PRIMARY KEY (game_id, member_id),
  FOREIGN KEY (game_id, member_id) REFERENCES entries(game_id, member_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS team_members_group ON team_members(game_id, team_id);

-- Keep old releases safe: their existing cancellation/update SQL must also
-- dissolve any team whose underlying partnership no longer exists.
CREATE TRIGGER IF NOT EXISTS dissolve_team_before_entry_delete
BEFORE DELETE ON entries
BEGIN
  DELETE FROM team_members WHERE game_id=OLD.game_id AND team_id IN
    (SELECT team_id FROM team_members WHERE game_id=OLD.game_id AND member_id=OLD.member_id);
END;
CREATE TRIGGER IF NOT EXISTS dissolve_team_before_partner_change
BEFORE UPDATE OF partner_id ON entries WHEN OLD.partner_id IS NOT NEW.partner_id
BEGIN
  DELETE FROM team_members WHERE game_id=OLD.game_id AND team_id IN
    (SELECT team_id FROM team_members WHERE game_id=OLD.game_id AND member_id=OLD.member_id);
END;

-- Guards keep inactive accounts blocked even if older application code is used.
CREATE TRIGGER IF NOT EXISTS inactive_session_insert
BEFORE INSERT ON sessions WHEN (SELECT active FROM members WHERE id=NEW.member_id)=0
BEGIN SELECT RAISE(ABORT,'Inactive member cannot sign in'); END;
CREATE TRIGGER IF NOT EXISTS inactive_session_update
BEFORE UPDATE ON sessions WHEN (SELECT active FROM members WHERE id=NEW.member_id)=0
BEGIN SELECT RAISE(ABORT,'Inactive member cannot sign in'); END;
CREATE TRIGGER IF NOT EXISTS inactive_entry_insert
BEFORE INSERT ON entries WHEN
  (SELECT active FROM members WHERE id=NEW.member_id)=0 OR
  (SELECT active FROM members WHERE id=NEW.partner_id)=0
BEGIN SELECT RAISE(ABORT,'Inactive member cannot register'); END;
CREATE TRIGGER IF NOT EXISTS inactive_entry_update
BEFORE UPDATE OF member_id,partner_id ON entries WHEN
  (SELECT active FROM members WHERE id=NEW.member_id)=0 OR
  (SELECT active FROM members WHERE id=NEW.partner_id)=0
BEGIN SELECT RAISE(ABORT,'Inactive member cannot register'); END;
CREATE TRIGGER IF NOT EXISTS revoke_inactive_sessions
AFTER UPDATE OF active ON members WHEN OLD.active=1 AND NEW.active=0
BEGIN DELETE FROM sessions WHERE member_id=NEW.id; END;
CREATE TRIGGER IF NOT EXISTS protect_last_active_admin_update
BEFORE UPDATE OF active,role ON members
WHEN OLD.active=1 AND OLD.role='admin' AND (NEW.active=0 OR NEW.role<>'admin')
  AND (SELECT count(*) FROM members WHERE active=1 AND role='admin')<=1
BEGIN SELECT RAISE(ABORT,'Cannot remove the last active administrator'); END;
CREATE TRIGGER IF NOT EXISTS protect_last_active_admin_delete
BEFORE DELETE ON members
WHEN OLD.active=1 AND OLD.role='admin'
  AND (SELECT count(*) FROM members WHERE active=1 AND role='admin')<=1
BEGIN SELECT RAISE(ABORT,'Cannot remove the last active administrator'); END;

-- Append-only application history, intentionally independent of game/account
-- foreign keys so later game deletion cannot erase who acted for whom.
CREATE TABLE IF NOT EXISTS registration_audit (
  id INTEGER PRIMARY KEY,
  created_at TEXT NOT NULL,
  actor_id INTEGER NOT NULL,
  actor_name TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  target_name TEXT NOT NULL,
  game_id INTEGER NOT NULL,
  game_date TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('register','cancel','form-team','leave-team')),
  before_json TEXT NOT NULL,
  after_json TEXT NOT NULL
);

-- Optional additive feature. Install explicitly on existing databases.
CREATE TABLE IF NOT EXISTS notification_preferences (
  member_id INTEGER PRIMARY KEY REFERENCES members(id),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  token TEXT NOT NULL UNIQUE,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notification_outbox (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  member_id INTEGER NOT NULL REFERENCES members(id),
  email TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','sent','failed','uncertain','skipped')),
  created_at INTEGER NOT NULL,
  next_attempt INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER,
  last_error TEXT,
  UNIQUE(event_id,member_id)
);
CREATE INDEX IF NOT EXISTS notification_due ON notification_outbox(state,next_attempt);

-- Private PDF bytes stay in the same encrypted-backup snapshot as permissions.
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 120),
  description TEXT NOT NULL DEFAULT '' CHECK(length(description)<=1000),
  filename TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'admin' CHECK(visibility IN ('admin','members')),
  content BLOB NOT NULL CHECK(typeof(content)='blob'),
  size INTEGER NOT NULL CHECK(size BETWEEN 1 AND 10485760 AND size=length(content)),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
  uploaded_by INTEGER NOT NULL REFERENCES members(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS document_audit (
  id INTEGER PRIMARY KEY,
  created_at TEXT NOT NULL,
  actor_id INTEGER NOT NULL REFERENCES members(id),
  document_id INTEGER NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('upload','edit','replace','delete')),
  old_visibility TEXT,
  new_visibility TEXT
);

-- Append-only record of successful sign-ins. Intentionally independent of
-- member foreign keys so retiring or merging an account never erases history.
CREATE TABLE IF NOT EXISTS login_history (
  id INTEGER PRIMARY KEY,
  created_at TEXT NOT NULL,
  member_id INTEGER NOT NULL,
  member_name TEXT NOT NULL,
  member_email TEXT NOT NULL,
  remembered INTEGER NOT NULL DEFAULT 0 CHECK(remembered IN (0,1))
);
CREATE INDEX IF NOT EXISTS login_history_created ON login_history(created_at);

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

-- Homepage slideshow, managed by administrators. Images are stored here (not in the public folder) so deployments never overwrite them.
-- Existing databases get this table from `node manage.mjs install-slides`, which also copies in the original two slides.
CREATE TABLE IF NOT EXISTS slides (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  position INTEGER NOT NULL,
  caption TEXT NOT NULL DEFAULT '' CHECK(length(caption)<=120),
  alt TEXT NOT NULL CHECK(length(alt) BETWEEN 1 AND 400),
  contain INTEGER NOT NULL DEFAULT 0 CHECK(contain IN (0,1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  image BLOB NOT NULL CHECK(typeof(image)='blob'),
  image_type TEXT NOT NULL CHECK(image_type IN ('image/webp','image/jpeg','image/png')),
  portrait BLOB CHECK(portrait IS NULL OR typeof(portrait)='blob'),
  portrait_type TEXT CHECK(portrait_type IS NULL OR portrait_type IN ('image/webp','image/jpeg','image/png')),
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

-- Convention cards: shared by a pair (the owner plus any editors), readable by every signed-in member.
-- Existing databases get these tables from `node manage.mjs install-cards`.
CREATE TABLE IF NOT EXISTS convention_cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES members(id),
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 80),
  description TEXT CHECK(description IS NULL OR length(description)<=400),
  card_data TEXT CHECK(card_data IS NULL OR (json_valid(card_data) AND length(card_data)<=262144)),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by INTEGER REFERENCES members(id)
);
CREATE TABLE IF NOT EXISTS convention_card_editors (
  card_id INTEGER NOT NULL REFERENCES convention_cards(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members(id),
  PRIMARY KEY (card_id, member_id)
);

-- Guest accounts: invited by a member, able to see only the dates they were invited to and to partner a convention card.
-- A member listed here is a guest; deleting the row promotes them to an ordinary member. activated_at stays NULL until the
-- guest has chosen a password. Invitation links are single-use and stored only as hashes.
-- Existing databases get these tables from `node manage.mjs install-guests`.
CREATE TABLE IF NOT EXISTS guest_accounts (
  member_id INTEGER PRIMARY KEY REFERENCES members(id),
  invited_by INTEGER NOT NULL REFERENCES members(id),
  created_at TEXT NOT NULL,
  activated_at TEXT
);
CREATE TABLE IF NOT EXISTS guest_invites (
  token_hash TEXT PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id),
  invited_by INTEGER NOT NULL REFERENCES members(id),
  created_at TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at TEXT
);
CREATE INDEX IF NOT EXISTS guest_invites_member ON guest_invites(member_id);

PRAGMA user_version = 1;
