import { DatabaseSync } from "node:sqlite";
import { existsSync, copyFileSync } from "node:fs";
import { privateFile } from "./db.mjs";

// The games table limits acbl_game_type with a CHECK list that SQLite cannot widen in
// place. This explicit, repeatable command rebuilds the table once so that the list
// (now including Online) matches schema.sql. Every game, registration and team is kept.
export const NEW_TYPES = ["online"];
export const gamesTableSql = db => db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='games'").get()?.sql || "";
export const gameTypesCurrent = db => NEW_TYPES.every(type => gamesTableSql(db).includes(`'${type}'`));

export function upgradeGameTypes(db) {
  if (gameTypesCurrent(db)) return { changed: false, games: db.prepare("SELECT count(*) AS n FROM games").get().n };
  const original = gamesTableSql(db);
  if (!original.includes("'acbl-wide'")) throw new Error("The games table is not in the expected form. No changes were made.");
  const widened = original.replace(/CREATE TABLE (IF NOT EXISTS )?"?games"?/i, "CREATE TABLE games_new")
    .replace("'acbl-wide'", `'acbl-wide',${NEW_TYPES.map(type => `'${type}'`).join(",")}`);
  const counts = () => Object.fromEntries(["games", "entries", "team_members", "registration_audit"].map(t => [t, db.prepare(`SELECT count(*) AS n FROM ${t}`).get().n]));
  const before = counts();
  // Foreign keys must be off while the parent table is replaced; this cannot run inside a transaction.
  db.exec("PRAGMA foreign_keys=OFF");
  try {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(widened);
      db.exec("INSERT INTO games_new(id,date,time,name,event_type,acbl_game_type) SELECT id,date,time,name,event_type,acbl_game_type FROM games");
      db.exec("DROP TABLE games");
      db.exec("ALTER TABLE games_new RENAME TO games");
      if (db.prepare("PRAGMA foreign_key_check").all().length) throw new Error("Foreign key check failed after the rebuild.");
      const after = counts();
      if (JSON.stringify(after) !== JSON.stringify(before)) throw new Error("Row counts changed during the rebuild.");
      db.exec("COMMIT");
    } catch (error) { db.exec("ROLLBACK"); throw error; }
  } finally { db.exec("PRAGMA foreign_keys=ON"); }
  return { changed: true, games: before.games };
}

// Command-line entry: copies the database next to itself first, then upgrades it.
export function upgradeGameTypesFile(filename = process.env.DB_PATH) {
  if (!filename) throw new Error("Set DB_PATH to the database file.");
  const file = privateFile(filename);
  if (!existsSync(file)) throw new Error("Database not found.");
  const db = new DatabaseSync(file, { allowExtension: false });
  try {
    db.exec("PRAGMA busy_timeout=5000");
    if (gameTypesCurrent(db)) return { changed: false, games: db.prepare("SELECT count(*) AS n FROM games").get().n, backup: null };
    db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    const backup = `${file}.before-game-types-${new Date().toISOString().replace(/[:.]/g, "-")}`;
    copyFileSync(file, backup);
    return { ...upgradeGameTypes(db), backup };
  } finally { db.close(); }
}
