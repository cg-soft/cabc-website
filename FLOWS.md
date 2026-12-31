# Main flows and checks

How the site behaves, organized by feature, with what to check after a change.
Installing, upgrading and operating it is covered in [OPERATIONS.md](OPERATIONS.md).

## General checks

- Run `npm test`.
- Check each changed page at 375px and at desktop width: no sideways page
  scrolling, usable by keyboard, names and other entered text shown as text.
- Use fictional data only. Send no real email and change nothing in production.

## Roles and navigation

- Signed-in pages have a header with identity, the View dropdown and Log out. It
  stays on screen while scrolling at every width. The club logo sits upper left.
- **Members:** Calendar, My Own Dates, Open Dates, the placeholder schedules,
  Convention cards, Invite a guest, Documents, Profile, Roster, Partnership map,
  Slideshow and About.
- **Administrators** also have Game Types (after Open Dates), Accounts and
  Reports.
- **Guests:** My dates, Convention cards, Slideshow, Profile and About, plus
  Help. The server limits guests to what those pages need, including removing
  their own entry. A page a guest cannot use redirects to the calendar, and
  documents are refused.
- The logo, clicked or activated with Enter, clears Acting for, the selected
  date and month, filters and cached data, then opens the start view. When
  signed out it goes to Home.
- The start view is chosen with **Start on** in Profile. It applies after
  sign-in, on a remembered visit, from the logo and on leaving the slideshow. If
  the start view is Slideshow, leaving it opens Calendar. A link to a particular
  page still opens that page after sign-in.

Check: each role sees only its own views, and the server refuses the rest.

## Public pages

- Home offers About, Help and Login over a slideshow that advances every 6.5
  seconds. It pauses on hover, focus or Space, and does not auto-advance when
  reduced motion is requested. Slides come from the administrators' slideshow,
  with two built-in collages as the fallback.
- The title is "Chinese American Bridge Club · San Francisco". Link previews use
  the Open Graph tags, and `www` redirects to the bare domain.
- **Help** gives two sign-in steps and four registration steps. Screenshots start
  collapsed and load lazily. Signed-in visitors can go back to the calendar.
- **About** shows text that administrators edit in Markdown (up to 6000
  characters, with Preview and Reset to original; changes are audited). Below it
  are collapsed sections: Website version (running and expected versions, start
  time and whether they match), Recent changes (newest first, member-visible
  changes only) and Credits.

Check: Help screenshots open and close by mouse, touch, Enter and Space, and
contain no browser chrome or real login values.

## Sign-in

- A normal sign-in lasts up to 12 hours and is held in memory, so a reload ends
  it.
- **Remember this device** is optional and unchecked. It keeps a 30-day sliding
  sign-in in a secure, HTTP-only cookie with request-forgery protection. It is
  unavailable in preview.
- Sign-in attempts are limited to 30 per address in 15 minutes, and password
  changes to 5.
- Placeholder accounts cannot sign in.
- Preview mode offers Try member, administrator and guest buttons.

## Calendar

- Opens on the first month with a game today or later. Previous and next skip to
  months with upcoming games, and Upcoming returns to the first. "No upcoming
  games" appears only when there are none.
- Wide screens (801px and up) show a month grid with a dance card that stays in
  view. Phones show an agenda list, and choosing a date scrolls to its card.
- Each date shows its name, a tag (team, ACBL type or Online), time, the number
  of pairs or teams, and a check mark when you are registered.
- The Calendar view also has Help, Export my games, the install-on-iPhone link
  and, for administrators, **+ Add date**.
- The calendar refreshes when the page becomes visible or comes back online.

## Registering on a dance card

- Register alone, looking for a partner, or with a partner, which registers both
  at once with no acceptance step. Each person has one partnership per game.
- The partner list leaves out named guests, inactive accounts and people already
  partnered. Non-administrators cannot pick the Director, and games that do not
  allow guests do not offer -Guest- (except to an administrator acting for
  someone).
- Cancel asks for confirmation. The partner stays registered as looking, and any
  team the pair was in is dissolved.
- The card lists registered pairs, people looking for a partner, directors,
  standby and unavailable. A **Card** link sits beside pairs that have a
  convention card.
- Past games are closed to registration, and cannot be edited or deleted from the
  card. Notes show when a game is online, is a team game or
  does not allow guests.

Check: long names stay readable, and two quick actions cannot create a second
partnership.

## Teams

- In a team game, register as a pair first. Either partner can then combine with
  another complete pair, which takes effect at once.
- A pair can be in only one team. Leaving a team keeps both pairs; cancelling a
  registration dissolves it.
- The card shows teams, pairs seeking teammates and singles.

## Placeholders

- There are four: -Guest-, -Standby-, -Unavailable- and -Director-. Several
  people can use one on the same game, and choosing it does not register anyone
  on the other side.
- A pair with -Guest- is a complete pair and can join a team.
- The other three are statuses and cannot form teams. Only an administrator can
  register a director, and -Director- takes only one partner account.
- Deactivating a placeholder removes its future assignments and leaves those
  people single.

## Date views

My Own Dates, Open Dates, Game Types, Standby and Director show a list on the
left and the chosen date on the right. On phones the detail appears under the
list. Lists are grouped by year.

- **My Own Dates:** your upcoming entries, or those of the person you act for,
  including standby, director and unavailable, with team status. Has search by
  player name and Print.
- **Open Dates:** upcoming games where you have no entry of any kind. **Possible
  partner** shows shared-date counts, narrows the list and preselects that
  partner. Nothing is registered until you press the button.
- **Game Types** (administrators): filter by ACBL type, edit a game in the right
  pane while the list stays, and Print.
- **Standby** and **Director:** every upcoming date, including empty ones. People
  can put themselves on standby or remove themselves. Administrators can add or
  remove other people (not guests), and only administrators assign directors.
  Someone already partnered on a date cannot be added. Members see only the
  director list on Director.
- **Several dates at once** on Standby and Director: click to toggle, Shift-click
  for a range, then review or clear. Up to 60 dates can be added or removed.
  Directors have an option to replace one already assigned. The result lists
  skipped dates with reasons.
- **Guest and Unavailable schedules:** a single read-only list with name search.
  Choosing a date opens it in Calendar.

## Printing

- My Own Dates, Game Types, Standby and Director print two columns under a title
  with the view, year and club logo. The sheet is built when Print is pressed and
  removed afterwards.
- The font runs from 14pt down to 9pt, adding pages by whole months if needed. A
  new year starts a new page.
- On your own dance card the partner is black, a run of unavailable dates shares
  one diagonal line, and dates without a partner show the game name or type in
  light grey. Months have no labels and may split across columns.
- Standby and Director print the people on duty.
- Guest and Unavailable schedules have no Print button.

## Managing games

- **Add date:** name (optional, up to 80 characters), Pairs (default) or Teams,
  ACBL type (default Club Game), date and time (default 11:30). One game per
  date.
- **Edit game** (from the dance card or Game Types): name, date, time, ACBL type,
  Guests allowed and Online. Pairs or Teams cannot change. Registrations are
  kept, and an edit based on an out-of-date copy is refused.
- Turning off guests keeps existing guest pairings and says how many there are.
- **Delete game** asks for confirmation with Cancel focused, removes entries and
  teams, and emails the cancellations.

## Acting for

- Administrators choose a member on Calendar, My Own Dates, Open Dates or
  Profile. The list has active members only: no guests or placeholders. The
  default is Myself.
- A banner shows who is being acted for, with **Return to myself**. The choice
  persists across views, is locked while saving and is not restored on a later
  visit.
- It applies to registering, cancelling, teams and that member's Profile.
  Changes are confirmed, checked against the current game and audited. The
  administrator gets no email about their own action.
- Export still downloads the signed-in person's games.

## Profile

- **Contact details:** address (up to 5 lines) and phone numbers.
- **Email notifications:** on by default, or off.
- **Start on:** your own start view. Administrator views are offered only to
  administrators.
- **Calendar subscription** (not for guests): create a private link that is shown
  once. A new link stops the old one, and Stop sharing ends it. The feed includes
  the past 30 days.
- **Password:** 12 to 128 characters, current password required. Changing it
  signs out all devices and revokes the subscription link.
- While acting for a member, Start on and the subscription are hidden. A password
  change needs the administrator's own password and a confirmation, and signs out
  the member.

## Calendar export

- Downloads your registrations from today onward as `.ics`, with three-hour
  events. Unavailable entries are left out; standby, directing and guest dates
  are labeled. A message appears if there is nothing to export.
- Check: re-importing updates events instead of duplicating them.

## Roster

- Lists active members and registered guests, tagged, with **Exclude guests**.
  Administrators can include inactive people. Placeholders are left out.
- Search covers name, email, phone and address. Phone punctuation is ignored
  when the search looks like a phone number.
- A contact card has email and phone links, the number of open dates in common
  and **Find dates together**. Administrators also get Act for this member and
  Edit details.
- Print adds a "Confidential" footer.

## Convention cards

- The list shows the cards you play; administrators see all cards. **New card** (standard 2/1) and
  **Duplicate** (copies the contents) both require a partner, who can be any
  active person, including guests. The partner is then fixed.
- Either partner, or an administrator, can edit a card or, after confirmation,
  delete it.
- Any member can view a card through its **Card** link. Guests see only cards
  they partner and cannot create or duplicate.
- The editor opens read-only with **Edit**. While editing it offers Done or
  Revert, and Save, along with Print, Export and Import. The size limit is 256KB.
- Saving over someone else's newer save offers a merge.
- The partner is emailed when a card is created or duplicated, not on save.
  Deleting emails the other partner, or both when an administrator who is not one
  of them deletes.

## Guests

- Members use **Invite a guest**: name, email and up to 20 dates that allow
  guests and where the member is not already partnered. A -Guest- entry on a
  chosen date is replaced. A member's email address cannot be invited, and there
  is a limit of 10 invitations a day.
- The invitation link works once and lasts seven days. The guest sets a name, a
  password of at least 12 characters and, optionally, contact details.
- The inviter or an administrator can resend until the guest registers. Members
  see their own guests; administrators see all.
- A guest sees their own dates and can cancel, and the member is told.

## Accounts

Administrators only.

- **Add member** with a password of at least 12 characters, shared privately.
  If the email is already in use, the message names the account, says whether
  it is inactive or a guest, and what to do instead.
- **Deactivate:** review the impact and confirm. The person is signed out and
  their entries from today onward are cancelled; history is kept. The last
  administrator cannot be deactivated.
- **Administrator access:** promotion takes effect at once; demotion signs the
  person out. You cannot remove your own access or the last administrator, and
  guests, inactive accounts and placeholders cannot be promoted.
- **Make guest a member.** A guest who has not registered is emailed a new
  seven-day link to finish registering; the old link stops working. Until then
  Invite a guest shows them to administrators, who can resend it. Resetting
  their password cancels the link.
- **Reactivate as guest** (deactivated accounts): the old password stops working
  and an invitation is emailed.

## Documents

- Administrators upload PDFs: up to 10MB each, 250MB and 1000 documents in
  total, with a title and optional description. Files with scripts, attachments
  or encryption are refused.
- The default audience is Administrators only. Publishing to All members needs a
  confirmation.
- Editing, replacing and deleting are checked against the current version, and
  deleting asks first.
- Documents open in a reader (page controls, fit width and zoom, Read page text)
  or download. Sign-in is required and no token appears in the address.
  Permissions follow the signed-in account, not Acting for.

## Slideshow

- Everyone signed in can open it full screen from View and use Exit.
- Administrators use **Edit** to add, change, reorder, hide or delete up to 12
  slides. Each has a wide picture, an optional phone picture, a caption,
  required alternative text and **Show whole picture**. Pictures are resized in
  the browser.

## Partnership map

- For members, not guests: anonymous dots and lines from past and upcoming games,
  numbered at random, with your own dot outlined. Selecting a dot shows its
  partners and games. Placeholders are left out.

Check: no names or account identifiers are exposed.

## Reports

Administrators only: pair frequency, sign-ins (7, 30, 90 or 365 days), members
who never signed in (guests excluded), recent administrator changes and Acting
for activity.

## Email

- Sent for registrations, cancellations, cancelled games, partner cancellations,
  shared and deleted convention cards, and guest invitations. The person who acted gets none,
  and replies go to them.
- The opt-out link opens a confirmation page; visiting it alone changes nothing.
- Queued mail is skipped if the recipient has opted out, is inactive or changed
  address, or if it is superseded, more than 48 hours old or about a past game.
  Guests who have not registered get only the invitation.
- A separate worker sends mail only when `EMAIL_ENABLED=1`, never in preview.
  Failed sends are retried up to five times; sends with an uncertain result are
  not retried automatically.

## iPhone Home Screen

- Launched from the Home Screen, the site opens at sign-in, or at the start view
  if the device is remembered.
- The service worker always uses the network and stores nothing. Offline actions
  show a notice and never report success.

## Command-line tools

- `manage.mjs`: `init`, `preview` (empty database only), `upgrade`,
  `reset-password`, `promote`, `demote` (confirm by typing DEMOTE; signs out),
  `merge-member` (`--dry-run` available; confirm by typing MERGE; refuses
  conflicts), `login-history`, `never-logged-in` and `pair-report`.
- `import-members.mjs` and `import-contacts.mjs` load CSV files. Member import is
  a dry run unless `--apply` is given.
- `backup.mjs` makes encrypted backups, keeps 12, verifies them and restores only
  to a new file.
- `mail-worker.mjs` reports status, reviews, runs and retries the mail queue.

## Deployment safeguards

- `schema.sql` can be applied repeatedly. Startup never changes the database and
  refuses an incomplete one.
- Public files are served from an allowlist, the database stays outside public
  directories, and the hosted entry point refuses preview mode.
- `release-version.mjs` stamps the public and server versions separately, so a
  public-only change needs no restart. `/api/version` reports them.
