# Operations: install, upgrade and run

Production layout (Dathorn): application code in `~/src/cabc-minimal`, public files directly in `~/public_html`, the private database in `private/` inside the application directory, never in the public directory. Nothing here is deployed automatically; every step on the server is manual.

## Layout and settings

| What | Where / value |
|---|---|
| Application directory | `/home/cabc/src/cabc-minimal` (all `.mjs`, `.cjs`, `.sql`, `package.json`) |
| Public directory | `/home/cabc/public_html` (the contents of `public/`: `index.html`, `app.js`, `style.css`, `config.js`, `web-app.js`, `pdf-viewer.mjs`, `print.mjs`, `roster.mjs`, `documents.mjs`, `panels.mjs`, `profile-page.mjs`, `accounts.mjs`, `reports-page.mjs`, `markdown.mjs`, `slides-page.mjs`, `cards-page.mjs`, `guests-page.mjs`, `calendar.mjs`, `network-page.mjs`, `sw.js`, `manifest.webmanifest`, icons, `club-logo.png`, `slides/`, `help/`, `vendor/`, `card/`) |
| Node | 22.13 or newer. Dathorn: `/opt/alt/alt-nodejs24/root/usr/bin/node`; use the absolute path in terminals and cron |
| Startup file | `app.cjs`, as the managed Node application's entry point |
| `PUBLIC_DIR` | Absolute path of the public directory, set on the managed application |
| `DB_PATH` | Path of the live database, outside every public directory. Dathorn: `/home/cabc/src/cabc-minimal/private/cabc-minimal`. The managed application's setting there is the relative `private/cabc-minimal`; use the absolute path in terminals and cron |
| `PORT` | Default 5005 (the host normally supplies it) |

Never upload or overwrite the database, `config.js` routing, `.htaccess`, symlinks or `node_modules`. Do not run the app from a public directory. `app.cjs` refuses preview mode and fictional preview data. Startup checks the schema and never migrates.

Check the runtime once:

```bash
node --version
node -e "const {DatabaseSync}=require('node:sqlite'); const db=new DatabaseSync(':memory:'); console.log(db.prepare('SELECT 1 AS ok').get())"
```

### One address (www redirect)

The web server serves the public files itself, so the `www.` redirect belongs in the public directory's `.htaccess`, not in the app. Add it once, above the block marked CloudLinux Passenger, after saving a copy of the file. Edit the file in place; never replace it.

```apache
<IfModule mod_rewrite.c>
RewriteEngine On
RewriteCond %{HTTP_HOST} ^www\.(.+)$ [NC]
RewriteCond %{REQUEST_URI} !^/\.well-known/
RewriteRule ^ https://%1%{REQUEST_URI} [R=301,L]
</IfModule>
```

## First installation

```bash
cd /home/cabc/src/cabc-minimal
umask 077
export DB_PATH=/ABSOLUTE/PATH/TO/private/club.sqlite
node manage.mjs init     # asks for name and email, prints a random password once
```

Then add members through Add member in the browser, or in bulk with the importer. Start (or restart) the Node application.

## Upgrading

1. **Back up first** with `backup.mjs run`, including the backup settings (see Backups).
2. **Upload** the changed application files to the application directory and the changed `public/` files to the public directory. Uploading the whole set of runtime files is always safe; a partial upload must include every file the change touches. The backend files are:
   - the app: `app.cjs`, `server.mjs`, `db.mjs`, `release.mjs`, `schema.sql`, `package.json`, `package-lock.json`, `convention-cards.mjs`, `documents.mjs`, `game-types.mjs`, `guests.mjs`, `icalendar.mjs`, `notifications.mjs`, `partnership-graph.mjs`, `pdf-assets.mjs`, `profile.mjs`, `reports.mjs`, `slides.mjs`
   - the command-line tools: `manage.mjs`, `merge-member.mjs`, `pair-report.mjs`, `import-members.mjs`, `import-contacts.mjs`, `backup.mjs`, `mail-worker.mjs`
3. **Check the schema.** `schema.sql` is the complete database structure, and the app refuses to start on a database that lacks a table, column or trigger (the message names what is missing). When a release adds tables, run `manage.mjs upgrade` before restarting (see Schema upgrades).
4. **Restart** the Node application when any backend file changed. Website-only updates (`public/` files) need no restart; hard-refresh browsers. `index.html` links `style.css`, `web-app.js` and `app.js` with a `?v=` release stamp, so upload `index.html` with them and browsers fetch the new files by themselves; `sw.js` is a small network-first service worker that stores nothing and makes the Home Screen app check the server on every open, so releases appear without re-adding it. Upload `sw.js` with the first release that has it; a phone running an older copy needs one re-add, or a clear of the site data, to pick it up.
5. **Verify**: on the server, `curl -I https://cabc.club/app.js` and the same for `/style.css` should return 200 (from another machine the host's bot check may answer with a "please wait" page instead), and About, Website version should show matching frontend and backend versions (see Versioning).

### Database schema

`schema.sql` is the one source of truth. A new installation runs `node manage.mjs init`, which creates every table, column and trigger in one step and records schema version 1. Startup checks that the expected tables, columns and triggers exist and never changes an existing database. A release that adds tables, indexes or triggers needs `manage.mjs upgrade` (see Schema upgrades). There are no versioned migrations: a release that changes an existing table, such as adding a column, would have to add an explicit migration.

For a second instance: set its own `DB_PATH`, run `init`, create the first administrator, and use the same application files as the first instance.

Compatibility notes: the Director rule, remembered-session renewal and the slideshow image allowlist live in `server.mjs`, so those releases need the backend files and a restart, not just `public/`.

## Command reference

On Dathorn every command uses the same form (shown once; substitute the script and arguments):

```bash
cd /home/cabc/src/cabc-minimal
env DB_PATH=/home/cabc/src/cabc-minimal/private/cabc-minimal /opt/alt/alt-nodejs24/root/usr/bin/node manage.mjs promote
```

| Command | Notes |
|---|---|
| `manage.mjs init` | One time; refuses if any account exists |
| `manage.mjs reset-password` | Asks for the email, prints a new password once, ends that account's sessions; will not reactivate an inactive account |
| `manage.mjs promote` / `demote` | Asks for the email. Promote keeps the account signed in (ask them to sign out and back in) and refuses an inactive account. Demote requires typing `DEMOTE`, ends the account's sessions and refuses to remove the last active administrator |
| `manage.mjs merge-member [--dry-run]` | Asks for the email to keep and the duplicate to retire; shows the plan; applying needs typing `MERGE`. Moves registrations, partner links and team places, refuses on conflicting bookings, deactivates the duplicate. Needs `merge-member.mjs`. Run the dry run first |
| `manage.mjs login-history [days]` | Last 30 days by default |
| `manage.mjs never-logged-in` | Read-only; active members with no recorded sign-in, leaving out guests and placeholders |
| `manage.mjs pair-report [--played]` | Read-only; no restart; needs `manage.mjs` and `pair-report.mjs` |
| `import-members.mjs FILE --dry-run` then `--apply` | CSV header `name,email,initial-password` (template in `examples/members-template.csv`); adds accounts only, never overwrites credentials; `--skip-existing` ignores known emails. `chmod 600` the CSV, delete it afterwards, and give members their passwords privately |
| `import-contacts.mjs FILE --dry-run` then `--apply` | CSV has an `email` column plus any of `address`, `home-phone`, `work-phone`, `cell-phone` (template in `examples/contacts-template.csv`). Members are matched by email; blank cells never clear anything; existing values are kept unless `--overwrite`. Inactive or unknown emails reject the whole file. `chmod 600` the CSV and delete it afterwards |
| `manage.mjs upgrade` | Adds missing tables, indexes and triggers; back up first (see Schema upgrades) |
| `manage.mjs preview` | Fictional data for an isolated preview only (`PREVIEW_MODE=1`), never real data |

`manage.mjs` commands that change accounts need an interactive terminal.

The `npm run members:import` and `npm run contacts:import` shortcuts work too, but npm swallows options such as `--apply`. Put a bare `--` before the file and options: `npm run contacts:import -- FILE.csv --apply`.

## Backups

On Dathorn, set all of these before any `backup.mjs` command. With only `DB_PATH`, the script looks for the key and backups beside the database and stops with "Backup key is missing".

```bash
cd /home/cabc/src/cabc-minimal
umask 077
export DB_PATH=/home/cabc/src/cabc-minimal/private/cabc-minimal
export BACKUP_DIR=/home/cabc/private/cabc-minimal/backups
export BACKUP_KEY_PATH=/home/cabc/private/cabc-minimal/backup-key.hex BACKUP_KEEP=12
/opt/alt/alt-nodejs24/root/usr/bin/node backup.mjs run      # one encrypted backup now
```

The other commands, with `node` meaning the same absolute path on Dathorn:

```bash
node backup.mjs setup      # once: creates the key (store a copy elsewhere)
node backup.mjs cron       # prints the Sunday 03:00 cron line to install
node backup.mjs verify BACKUP_FILE
node backup.mjs restore BACKUP_FILE /path/to/restore-check.sqlite   # never over production
```

Backups are encrypted copies of the live database (including documents and login history), keeping the last 12. The code does not install the cron job. Test a restore to a scratch file before relying on it.

## Email notifications

Members turn notices on or off in Profile (administrators can do so for a member there). Notices are sent from `calendar@cabc.club`. The Reply-To is the email address of the member who triggered the notice (a partner, or an administrator acting for someone), so replies reach that person. Nothing reads replies on the site itself.

Registration and cancellation mail is queued by the app and sent by a separate worker; SMTP never runs inside a calendar request, so mail outages do not block registration.

1. Install `nodemailer`. On Dathorn it is already installed, and `node_modules` there is a link into the host's Node environment: do not run `npm ci` in the application directory or upload `node_modules`. If `package.json` changes its dependencies, upload it with `package-lock.json` and use **Run NPM Install** on the host's Setup Node.js App page. On a server without that link, run `npm ci --omit=dev --ignore-scripts`.
2. Create a private env file (for example `/home/cabc/private/cabc-mail.env`, mode 600), outside every public directory:

```text
EMAIL_ENABLED=0
DB_PATH=/ABSOLUTE/PATH/TO/live-database
SMTP_HOST=mail.cabc.club
SMTP_PORT=465
SMTP_USER=calendar@cabc.club
SMTP_PASSWORD=SET_THIS_PRIVATELY
CABC_SITE_URL=https://cabc.club
MAIL_BATCH_SIZE=5
```

3. Check with `node --env-file=/home/cabc/private/cabc-mail.env mail-worker.mjs status`, then set `EMAIL_ENABLED=1` and install the five-minute cron job:

```cron
*/5 * * * * umask 077; '/opt/alt/alt-nodejs24/root/usr/bin/node' --input-type=module -e 'import { readFileSync } from "node:fs"; import { parseEnv } from "node:util"; import { runWorker } from "/home/cabc/src/cabc-minimal/mail-worker.mjs"; try { const env = { ...process.env, ...parseEnv(readFileSync("/home/cabc/private/cabc-mail.env", "utf8")) }; console.log(new Date().toISOString(), await runWorker({ env })); } catch (error) { console.error(new Date().toISOString(), "Mail worker failed:", error.code || error.name); process.exitCode = 1; }' >> /home/cabc/private/cabc-mail.log 2>&1
```

4. If a message fails: `mail-worker.mjs review` lists problems; `mail-worker.mjs retry ID --confirm-may-duplicate` re-sends one (it may duplicate if the first attempt actually went out). To stop mail, set `EMAIL_ENABLED=0`.

Rules: the person acting is never notified of their own action; a real partner is told when registered or left without a partner; a member is told when someone else cancels for them; game deletion notifies registrants once; the partner is told when a convention card with them is created, duplicated or deleted; opt-outs apply to every notice except a guest invitation; placeholders never receive mail; reminders, announcements and game edits are not sent.

## Versioning

The frontend (`public/app.js`) and backend (`release.mjs`) carry separate version stamps, shown in About, Website version, which compares them with `/api/version`. After any application change, regenerate the stamps and test:

```sh
npm run release:version
npm test
```

Website-only releases change only the frontend stamp and need no restart; any backend change needs the backend files and a restart. A mismatch on the About page after an upload means a file was missed or the application was not restarted.

## Troubleshooting

- 404 for `app.js`, `config.js` or `style.css`: the public files are not in the public directory, or `PUBLIC_DIR` is wrong.
- "Incompatible database schema" or "schema is incomplete" at startup: the database lacks something in this release's `schema.sql`. Check `DB_PATH` points at the live file. If tables or triggers are missing after an upload, back up and run `manage.mjs upgrade`; otherwise restore a backup. Startup never alters a database.
- Commands report "Database not initialized": `DB_PATH` is relative, mistyped or points at a different file. Use the absolute live path and the absolute Node path.
- A feature seems missing after an upload: check the About version panel for a frontend/backend mismatch, then restart.

## Schema upgrades (one command)

When a release adds tables (the slideshow, convention cards and guest accounts each did), back up, upload the files, then run once, before restarting: `manage.mjs upgrade`, in the form shown under Command reference. It applies `schema.sql`, which adds missing tables, indexes and triggers. It does not add columns to existing tables or change existing data, and running it again changes nothing. The new code refuses to start until the structure is complete. Releases that add no tables need no such step.

Tables added this way: the slideshow pictures live in `slides`; convention cards in `convention_cards` and `convention_card_editors`; guest accounts in `guest_accounts` and `guest_invites`. A guest is a member row with a `guest_accounts` row, and promoting the guest deletes that row. Invitation links last 7 days and a member can send 10 invitations a day.

## Convention card editor

The editor is the open-source convention-card project (bridge-craftwork/convention-card, tag v0.65.0), built off the server: on a development machine run `npm run build-card` (it installs `card-build/` from its lockfile, applies `card-build/patch-editor.mjs`, which hides the editor's own New, Duplicate, Rename, Delete and PDF-preview buttons and defaults to the ACBL Classic view, and writes `public/card/`). Upload the whole `public/card/` directory with the other public files; the server needs no Node packages for it. `card-build/` itself and its `node_modules` are never uploaded.
