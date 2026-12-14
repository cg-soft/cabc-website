// Dependency-free iCalendar export. Games store Pacific local start times only.
// Games do not store an end time, so every exported event lasts a fixed three hours.
const text = value => String(value)
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
  .replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n")
  .replace(/;/g, "\\;").replace(/,/g, "\\,");

// RFC 5545: fold at 75 octets, never in the middle of a UTF-8 character.
function fold(line) {
  const parts = []; let current = "", bytes = 0;
  for (const character of line) {
    const size = Buffer.byteLength(character, "utf8");
    if (bytes + size > 75) { parts.push(current); current = " "; bytes = 1; }
    current += character; bytes += size;
  }
  parts.push(current);
  return parts.join("\r\n");
}

// "CABC directing", "CABC standby", "CABC with <partner>", or plain "CABC" when no partner is named.
const summary = game => game.directing ? "CABC directing" : game.standby ? "CABC standby" : game.partner ? `CABC with ${game.partner}` : "CABC";

export function registeredGamesCalendar(games, now = new Date(), { refresh = false } = {}) {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Chinese American Bridge Club//Registered games//EN",
    "CALSCALE:GREGORIAN", "X-WR-CALNAME:CABC - My registered games",
    // A subscribed calendar asks the phone to check back about every six hours.
    ...(refresh ? ["REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H"] : []),
    // Modern US Pacific daylight-saving rules, applicable to this club's future games.
    "BEGIN:VTIMEZONE", "TZID:America/Los_Angeles",
    "BEGIN:DAYLIGHT", "DTSTART:20070311T020000", "TZOFFSETFROM:-0800",
    "TZOFFSETTO:-0700", "TZNAME:PDT", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU", "END:DAYLIGHT",
    "BEGIN:STANDARD", "DTSTART:20071104T020000", "TZOFFSETFROM:-0700",
    "TZOFFSETTO:-0800", "TZNAME:PST", "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU", "END:STANDARD",
    "END:VTIMEZONE"
  ];
  for (const game of games) {
    if (!Number.isSafeInteger(game.id) || game.id <= 0 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(game.date) ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(game.time))
      throw new Error("Invalid game data for calendar export.");
    lines.push(
      "BEGIN:VEVENT",
      // Preserve legacy UIDs across domain moves so existing events keep their identity.
      `UID:cabc-game-${game.id}-${game.date}@bridge.cabc.club`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=America/Los_Angeles:${game.date.replace(/-/g, "")}T${game.time.replace(":", "")}00`,
      "DURATION:PT3H",
      `SUMMARY:${text(summary(game))}`,
      `DESCRIPTION:${text((game.directing ? "You are assigned to direct this game at Chinese American Bridge Club." : game.standby ? "You are on standby for this game at Chinese American Bridge Club." : "Duplicate bridge at Chinese American Bridge Club.") + (game.name ? `\nGame: ${game.name}` : "") + "\nA snapshot of your registration. Check the club website for changes.")}`,
      "URL:https://cabc.club/#calendar",
      "CLASS:PRIVATE", "END:VEVENT"
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
