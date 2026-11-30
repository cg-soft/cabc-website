// Operator-only CSV import of mailing addresses and phone numbers.
// Members are matched by email. Blank cells never clear stored details, and
// stored details are kept unless --overwrite is given.
import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT, transaction, wildcardType } from "./db.mjs";
import { ImportError, parseRecords, privatePath, readPrivateCsv } from "./import-members.mjs";
import { CONTACT_FIELDS, cleanAddress, cleanPhone, profileAvailable, readContact } from "./profile.mjs";

const MAX_ROWS = 5000;
const COLUMNS = { email: null, address: "address", "home-phone": "homePhone", "work-phone": "workPhone", "cell-phone": "cellPhone" };
const USAGE = "Usage: node import-contacts.mjs PRIVATE.csv [--dry-run | --apply] [--overwrite]";
const HEADER_HELP = "CSV needs an email column plus at least one of: address, home-phone, work-phone, cell-phone";
const issuesText = issues => ["Import rejected; no members changed.", ...issues.slice(0, 50),
  ...(issues.length > 50 ? [`${issues.length - 50} additional validation errors.`] : [])].join("\n");

// Diagnostics name lines and rules, never the personal values themselves.
export function parseContacts(text) {
  const records = parseRecords(text, MAX_ROWS);
  if (!records.length) throw new ImportError(`CSV is empty. ${HEADER_HELP}`);
  const header = records.shift().fields.map(value => value.trim().toLowerCase());
  if (new Set(header).size !== header.length || header.some(name => !(name in COLUMNS)) ||
      !header.includes("email") || header.length < 2) throw new ImportError(`${HEADER_HELP}. Headers must be unique.`);
  if (!records.length) throw new ImportError("CSV has no member rows.");
  const rows = [], issues = [], seen = new Map();
  for (const record of records) {
    if (record.fields.length !== header.length) { issues.push(`Line ${record.line}: expected ${header.length} columns.`); continue; }
    const values = Object.fromEntries(header.map((name, i) => [name, record.fields[i]]));
    try {
      const email = values.email.trim().toLowerCase();
      if (!email) throw new ImportError("Email is required.");
      if (seen.has(email)) throw new ImportError(`Duplicate email within the CSV; first occurrence is on line ${seen.get(email)}.`);
      seen.set(email, record.line);
      const contact = {};
      for (const name of header) {
        const key = COLUMNS[name];
        if (!key) continue;
        const clean = key === "address" ? cleanAddress(values[name]) : cleanPhone(values[name], key);
        if (clean) contact[key] = clean;
      }
      rows.push({ line: record.line, email, contact });
    } catch (error) { issues.push(`Line ${record.line}: ${error.message}`); }
  }
  if (issues.length) throw new ImportError(issuesText(issues));
  return rows;
}

function plan(db, rows, overwrite) {
  if (!profileAvailable(db)) throw new ImportError("Run node migrate.mjs profile first; contact details are not installed.");
  const members = new Map(db.prepare("SELECT id,name,email,active FROM members").all().map(row => [row.email.toLowerCase(), row]));
  const issues = [], updates = [];
  const summary = { rows: rows.length, updated: 0, unchanged: 0, fieldsSet: 0, fieldsKept: 0 };
  for (const row of rows) {
    const member = members.get(row.email);
    if (!member || wildcardType(member.name)) { issues.push(`Line ${row.line}: no member with that email.`); continue; }
    if (!member.active) { issues.push(`Line ${row.line}: member is inactive.`); continue; }
    const current = readContact(db, member.id), next = { ...current };
    let changed = 0;
    for (const key of Object.keys(CONTACT_FIELDS)) {
      const value = row.contact[key];
      if (!value || value === current[key]) continue;
      if (current[key] && !overwrite) { summary.fieldsKept++; continue; }
      next[key] = value; changed++;
    }
    if (changed) { updates.push({ id: member.id, contact: next }); summary.updated++; summary.fieldsSet += changed; }
    else summary.unchanged++;
  }
  if (issues.length) throw new ImportError(issuesText(issues));
  return { updates, summary };
}

export function importContacts({ csvPath, database = process.env.DB_PATH || path.join(ROOT, "data/club.sqlite"),
  apply = false, overwrite = false } = {}) {
  if (!csvPath) throw new ImportError("Provide a private CSV filename.");
  const file = privatePath(database);
  if (!existsSync(file)) throw new ImportError("Database not initialized or DB_PATH is wrong.");
  const rows = parseContacts(readPrivateCsv(csvPath, { secret: false }));
  const db = new DatabaseSync(file, apply ? {} : { readOnly: true });
  try {
    if (!apply) return { dryRun: true, ...plan(db, rows, overwrite).summary };
    db.exec("PRAGMA busy_timeout=5000;");
    return transaction(db, () => {
      const { updates, summary } = plan(db, rows, overwrite);
      const save = db.prepare("UPDATE members SET address=?,phone_home=?,phone_work=?,phone_cell=? WHERE id=?");
      for (const { id, contact } of updates)
        save.run(contact.address || null, contact.homePhone || null, contact.workPhone || null, contact.cellPhone || null, id);
      return { dryRun: false, ...summary };
    });
  } finally { db.close(); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.umask(0o077);
  const args = process.argv.slice(2);
  try {
    if (args.length === 1 && args[0] === "--help") console.log(USAGE);
    else {
      const files = args.filter(arg => !arg.startsWith("--"));
      const unknown = args.filter(arg => arg.startsWith("--") && !["--dry-run", "--apply", "--overwrite"].includes(arg));
      if (files.length !== 1 || unknown.length || (args.includes("--dry-run") && args.includes("--apply"))) throw new ImportError(USAGE);
      const r = importContacts({ csvPath: files[0], apply: args.includes("--apply"), overwrite: args.includes("--overwrite") });
      console.log(`${r.dryRun ? "DRY RUN: would update" : "IMPORT COMPLETE: updated"} ${r.updated} of ${r.rows} members (${r.fieldsSet} fields); ${r.unchanged} already up to date.`);
      if (r.fieldsKept) console.log(`${r.fieldsKept} existing values were kept; use --overwrite to replace them.`);
      console.log(r.dryRun ? "No members changed. Repeat with --apply to import." : "Blank cells and unlisted members were left unchanged.");
    }
  } catch (error) {
    console.error(error instanceof ImportError ? error.message : "Import failed. Check the database and permissions. No partial import was committed.");
    process.exitCode = 1;
  }
}
