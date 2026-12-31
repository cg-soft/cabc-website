# Chinese American Bridge Club: calendar website

A small members-only calendar for the club's Monday duplicate games. Members register alone or with a partner and can invite guests to play with them; administrators manage dates, members and documents. Plain HTML/CSS/JavaScript, a Node server and SQLite (`node:sqlite`). No build step and no runtime dependencies other than optional email.

Installing, upgrading and operating it: [OPERATIONS.md](OPERATIONS.md). Behaviour specification: [FLOWS.md](FLOWS.md). Test and QA record: [QA.md](QA.md), [ACCEPTANCE.md](ACCEPTANCE.md).

## Who can do what

| | Members | Administrators (in the browser) | Command line only (operator) |
|---|---|---|---|
| Account | Sign in, optionally remember this device; Profile (contact details, email notifications, password); print the member roster; Help; About | Everything members can do, plus the Profile of any active member; make or remove administrators | Create first administrator, reset a forgotten password |
| Calendar | Register alone or with a partner, cancel own registration, see all pairs and teams for a date | Add, edit and delete games (Pairs or Teams, plus an editable ACBL game type) | |
| Show selector | All members, My Own Dates, `-Guest-`, `-Standby-`, `-Unavailable-`, `-Director-` schedules | | |
| Teams | Combine two complete pairs on a Teams date; leave a team | | |
| Export | Download own upcoming games as `.ics` | | |
| Convention cards | Create, duplicate, edit and delete own cards; read any pair's card from a dance card | Edit or delete any card | |
| Partnership map | View the anonymous map | | |
| Start view | Choose in Profile which view opens after login, from the club logo and on leaving the slideshow (guests too) | | |
| Slideshow | Watch the homepage pictures full screen | Add, edit, order, hide and delete pictures | |
| Documents | Open and download PDFs shared with all members | Upload, replace, delete, choose visibility | |
| Members | | Add a member, deactivate a member, edit a member's Profile (contact details, email notifications, password), include inactive members on the roster | Bulk-import from CSV, merge duplicate accounts |
| On behalf of others | | Acting for: register, cancel and form teams for any active member; assign `-Director-` | |
| Guests | Invite a guest by email, resend the invitation, see their own guests | See all guests, make a guest a member, reactivate a deactivated person as a guest | |
| Reports | | Reports page: pair frequency, sign-ins, never signed in, administrator changes, Acting for activity | `login-history`, `never-logged-in`, `pair-report` |
| Maintenance | | | Database schema, backups, email worker, release stamping |

Administrators can make another active member an administrator, or remove that access, under Accounts. Nobody can remove their own access or that of the last active administrator. The command line's `promote` and `demote` do the same job when needed.

## Members

- **Sign in.** Email and password. Ordinary sessions last 12 hours and end on a full reload. The optional "Remember this device for 30 days" box keeps a secure cookie that renews on each visit, so a regularly used device stays signed in; a device idle for 30 days signs out. Logging out, a password change or reset, or deactivation ends remembered sessions. Use it only on a personal device.
- **Calendar.** Opens at the first month with a game today or later. Each game shows a pair count (team games count complete teams). Selecting a date shows its dance card with the registered pairs and anyone looking for a partner. Dates and cutoffs use Pacific time, and past games are read-only.
- **Partners.** Register alone ("I'm looking for a partner") or pick an available partner, which registers both immediately with no acceptance step. A member can be in one partnership per game. Either partner can cancel; the other stays registered and becomes available again.
- **Teams.** On a Teams date, register as a pair, then combine with one other complete pair to make a team of four. Leaving a team keeps both pair registrations; cancelling an individual dissolves the team and leaves the other pair intact.
- **Placeholders.** Shared accounts that cannot sign in and can be used by several members in one game: `-Guest-` completes a pair with an unregistered guest (and can form teams); `-Standby-` and `-Unavailable-` are member states that are not pairs, cannot form teams and cannot be picked as a partner. `-Director-` marks directing duty; everyone can see it, only administrators can register it, and it takes no pair or team slot.
- **Show.** Switches the calendar between all members, My Own Dates (every upcoming assignment across all months) and a placeholder's upcoming schedule.
- **Export my games.** Downloads `cabc-my-games.ics` with the member's own registrations from today onward (no names, emails or tokens). It is a snapshot and does not update when games change.
- **Profile.** One page for optional contact details (a multi-line mailing address and home, work and cell phone numbers), email notifications and password. Members edit only their own details, but every active member's details appear on the roster, so enter only what you are happy to share with the club. Phone numbers get light validation (7 to 15 digits, optional extension); addresses are limited to 5 lines and 300 characters.
- **Email.** Registration and cancellation notices, and a note to the partner when a convention card with them is created, duplicated or deleted, are on by default and each member can opt out, from Profile or from a link in the email. The Reply-To is the member who triggered the notice. People are not notified of their own actions. Game cancellation is treated like a member cancellation. Mail comes from calendar@cabc.club.
- **Convention cards.** Choose Convention cards to create a card with a partner, starting from a standard 2/1 card, or duplicate one of your cards for another partner. A card is named for its players. Either partner, or an administrator, can edit or delete it. The partner cannot be changed: duplicate the card for another partner and delete the old one. Every member can read a pair's card from the Card link on the dance card. If your partner saved since you opened the card, the editor reports it so the changes can be merged. The editor is [convention-card](https://github.com/bridge-craftwork/convention-card), built into `public/card/`.
- **Partnership map.** An anonymous picture of who partners with whom, counting past and upcoming games. Each dot is a person and each line a partnership; thicker lines mean more games, and colors show clusters of people who mostly play together. Your own dot is outlined; select any dot to see its number of partners and games. No names, IDs or emails are sent to the page. Placeholders are left out.
- **Documents.** PDFs that administrators share with all members open in the page or download.
- **Help and About.** Help has an illustrated sign-in and partner guide. About has the club details, a collapsed Website version panel and a dated list of recent changes.
- **iPhone.** Safari, Share, Add to Home Screen, Open as Web App. It opens the calendar, needs a connection, and has its own sign-in separate from Safari: tick Remember this device inside the app. It checks the server on every open, so updates appear without re-adding it.

## Guests

A guest is someone outside the club who has their own sign-in and plays as a member's partner.

- **Inviting.** A member chooses Invite a guest, enters a name and email address, and can pick up to 20 upcoming dates that admit guests. The member and guest are registered as partners on those dates. A date where the member planned to bring `-Guest-` is taken over by the named guest; a date where they already have another partner is skipped.
- **Registering.** The guest is emailed a link, valid for 7 days, to choose a password and optionally add contact details. The member or an administrator can resend it until the guest registers. A member can send 10 invitations a day. Invitations need the email worker to be running.
- **What guests can do.** See their own upcoming dates and partners, cancel a date (the member is told), edit their Profile, watch the slideshow, and open and edit convention cards they are an editor of. They cannot see the club calendar, roster, documents or partnership map, or create cards.
- **What members see.** The roster lists registered guests with a guest tag; Exclude guests hides them.
- **Guest policy per game.** Games admit guests unless an administrator turns off Guests allowed. Turning it off stops new guest registrations; pairings already made stay, and Edit game says how many. An administrator acting for a member can still register `-Guest-` as an exception.
- **Becoming a member.** An administrator can choose Make guest a member on Accounts. A guest who has not registered yet is emailed a new link to finish registering, which an administrator can resend from Invite a guest.

Guest accounts are separate from the `-Guest-` placeholder, which stands for an unnamed visitor and cannot sign in.

## Administrators

Controls appear above the calendar after signing in as an administrator.

- **Add date / Edit game / Delete game.** Add a date with an optional name, Pacific start time (default 11:30) an event type (Pairs or Teams) and an ACBL game type: Club Game (default), Club Championship, Club Appreciation, Charity, STaC, Royal STaC, Club Membership Game, Junior Fund, Educational Foundation, Grass Roots FUNd, International Fund, Inter-Club Championship, Unit Championship or ACBL-wide Game. Edit changes name, date, time and ACBL game type, and keeps every registration. A game type other than Club Game shows as a tag on the calendar and in notices and calendar files. Delete shows the affected registrations and needs confirmation. Past games cannot be changed. Pairs or Teams is fixed at creation; the ACBL game type needs the game-types migration.
- **Add member.** Creates an account with a password you pass on privately; the site does not email passwords. Placeholders (`-Guest-`, `-Standby-`, `-Unavailable-`, `-Director-`) are ordinary members with those exact names, created once through Add member. `-Director-` is needed before directors can be assigned.
- **Deactivate member.** Review, then confirm. It signs the person out, blocks login and partner selection, and cancels registrations from today onward; past records and names stay. The last active administrator is protected, and password resets, promotion and imports never reactivate an account.
- **Reactivate as guest.** The one way back for a deactivated person: they return as a guest with no administrator access, their old password stops working, and they are emailed a link to choose a new one. Make guest a member restores membership. Past games stay; cancelled registrations do not return.
- **Profile of another member.** On Profile, choose "Profile of" and pick a member to edit their contact details, email notifications or password. A banner names the member. Changing a password needs your own password and a confirmation box, ends all of that member's sessions and does not force a change at next login. Each change on someone's behalf is logged (who, whom, which fields; never values or passwords).
- **Roster.** Every member can open and print the active roster with email, phone numbers and mailing address, alphabetically by name as stored. Placeholders are left out. Administrators can tick Include inactive members to add the rest.
- **Acting for.** Manage another active member's registration, partner or placeholder status and team without signing in as them. A banner names the target; your own password and document controls stay yours (Profile has its own member picker). Delegated changes are written to an audit table, and stale game reviews are rejected.
- **Documents.** Upload a PDF (10 MB each, 250 MB in total) with a title, optional description and visibility: Administrators only (default) or All members, which needs an explicit checkbox. Edit or replace, or delete with confirmation. Permissions follow the signed-in account, never Acting for.

## Command line

Run on the server in an interactive terminal from the application directory, with `DB_PATH` set to the live database. Commands are listed with their Dathorn form in [OPERATIONS.md](OPERATIONS.md#command-reference).

| Command | Purpose |
|---|---|
| `manage.mjs init` | Create the database and first administrator (one time) |
| `manage.mjs reset-password` | Generate a new password for any account (never emailed) |
| `manage.mjs promote` / `demote` | Grant or remove administrator access (demote needs typing `DEMOTE`; the last administrator is protected) |
| `manage.mjs merge-member [--dry-run]` | Merge a duplicate account into the one to keep, without losing registrations; the duplicate is retired, not deleted |
| `manage.mjs login-history [days]` | Successful sign-ins, newest first, Pacific time |
| `manage.mjs pair-report [--played]` | Registered pairs for upcoming dates with a count per pair; `--played` adds past games |
| `import-members.mjs FILE.csv --dry-run / --apply` | Bulk-add members from `name,email,initial-password` |
| `import-contacts.mjs FILE.csv --dry-run / --apply` | Bulk-load addresses and phone numbers by member email |
| `backup.mjs setup / run / cron / verify / restore` | Encrypted weekly backups |
| `mail-worker.mjs status / review / retry` | Email delivery |

With the `npm run` shortcuts (`members:import`, `contacts:import`), put a bare `--` before the arguments so npm passes `--apply` through: `npm run contacts:import -- FILE.csv --apply`.

## Limits to know

- Cancelled registrations leave no record, except changes made through Acting for (audit log). Reports count only registrations still in the database.
- Login throttling is per process and per IP. There is no multi-factor sign-in and no forced password change.
- The slideshow shows two photo collages made from club photos.

## License

The code and technical documentation are released under the [MIT License](LICENSE), copyright (c) 2026 Christian Goetze.

The license does not cover the Chinese American Bridge Club's name or logo, the app icons, the photos and slides, the club's About text, or the screenshots of the site. Bundled third-party material keeps its own terms; see [THIRD-PARTY.md](THIRD-PARTY.md).
