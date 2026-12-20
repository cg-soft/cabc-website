import { wildcardType } from "./db.mjs";
import { upcomingPairs } from "./pair-report.mjs";

// Read-only administrator reports. Shared by the Reports view and manage.mjs.
export function pairFrequency(db, today) {
  const { report, totals } = upcomingPairs(db, today, true);
  return {
    games: report.length, past: report.filter(g => g.date < today).length,
    pairs: totals.map(t => ({ label: t.label, played: t.played, upcoming: t.upcoming, last: t.last }))
      .sort((a, b) => b.played - a.played || b.upcoming - a.upcoming || a.label.localeCompare(b.label))
  };
}
export function logins(db, days, now = Date.now()) {
  const since = new Date(now - days * 86400000).toISOString();
  const rows = db.prepare("SELECT created_at,member_name,member_email,remembered FROM login_history WHERE created_at>=? ORDER BY id DESC").all(since)
    .map(row => ({ createdAt: row.created_at, name: row.member_name, email: row.member_email, remembered: row.remembered === 1 }));
  return { days, since, rows, distinct: new Set(rows.map(row => row.email)).size };
}
// Active members with no recorded sign-in. Sign-ins are only recorded from the day login history began.
export function neverLoggedIn(db) {
  const members = db.prepare("SELECT id,name,email FROM members WHERE active=1 AND id NOT IN (SELECT member_id FROM login_history) AND id NOT IN (SELECT member_id FROM guest_accounts) ORDER BY name,email").all()
    .filter(member => !wildcardType(member.name)).map(member => ({ name: member.name, email: member.email }));
  const first = db.prepare("SELECT min(created_at) AS first FROM login_history").get().first;
  return { members, recordedSince: first || null };
}
export function describeNeverLoggedIn({ members, recordedSince }) {
  const lines = [`Active members who have never signed in: ${members.length}${recordedSince ? ` (sign-ins recorded since ${recordedSince.slice(0, 10)})` : " (no sign-ins recorded yet)"}`];
  for (const member of members) lines.push(`${member.name} <${member.email}>`);
  return lines.join("\n");
}
// Administrator promotions and demotions, newest first (recorded by auditRole in profile.mjs).
export function roleChanges(db, limit = 100) {
  return db.prepare("SELECT value FROM metadata WHERE key LIKE 'role-audit:%' ORDER BY key DESC LIMIT ?").all(limit)
    .map(row => { try { return JSON.parse(row.value); } catch { return null; } }).filter(Boolean)
    .map(v => ({ at: v.at, action: v.action, actor: v.actor, target: v.target }));
}
// What administrators did while acting for members: profile edits and password resets (profile_audit)
// and registration changes (registration_audit), merged newest first.
export function actingActivity(db, limit = 200) {
  const profile = db.prepare("SELECT created_at,actor_name,target_name,action,detail FROM profile_audit ORDER BY id DESC LIMIT ?").all(limit)
    .map(r => ({ at: r.created_at, actor: r.actor_name, target: r.target_name, kind: "Profile", action: r.action, detail: r.detail }));
  const scheduling = db.prepare("SELECT created_at,actor_name,target_name,action,game_date FROM registration_audit WHERE actor_id<>target_id ORDER BY id DESC LIMIT ?").all(limit)
    .map(r => ({ at: r.created_at, actor: r.actor_name, target: r.target_name, kind: "Scheduling", action: r.action, detail: r.game_date }));
  return [...profile, ...scheduling].sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}
export const reportDays = value => {
  const days = value === null || value === undefined || value === "" ? 30 : Number(value);
  return Number.isInteger(days) && days >= 1 && days <= 99999 ? days : null;
};
