import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { openDatabase, addMember } from "./db.mjs";
import { upgradeGameTypesFile, gamesTableSql } from "./upgrade-game-types.mjs";
import { GAME_TYPES } from "./game-types.mjs";

// Rebuild the games table the way a database created before Online existed has it.
function downgrade(file) {
  const raw = new DatabaseSync(file);
  raw.exec("PRAGMA foreign_keys=OFF");
  const sql = gamesTableSql(raw).replace(",'online'", "").replace(/CREATE TABLE (IF NOT EXISTS )?"?games"?/, "CREATE TABLE games_old");
  raw.exec(sql); raw.exec("INSERT INTO games_old SELECT * FROM games; DROP TABLE games; ALTER TABLE games_old RENAME TO games");
  raw.close();
}

test("the Online game type upgrade", async t => {
  const directory = mkdtempSync(path.join(tmpdir(), "cabc-game-types-upgrade-"));
  const file = path.join(directory, "club.sqlite");
  try {
    let db = openDatabase(file, true);
    const password = "Fictional-upgrade-tests-12345";
    const a = addMember(db, { name: "QA A", email: "a@example.test", password });
    const b = addMember(db, { name: "QA B", email: "b@example.test", password });
    db.prepare("INSERT INTO games(id,date,time,name,event_type,acbl_game_type) VALUES(7,'2026-11-02','11:30','Monday','teams','stac')").run();
    db.prepare("INSERT INTO games(id,date,time) VALUES(8,'2026-11-09','11:30')").run();
    db.prepare("INSERT INTO entries VALUES(7,?,?),(7,?,?)").run(a, b, b, a);
    db.prepare("INSERT INTO team_members VALUES(7,?,'t1'),(7,?,'t1')").run(a, b);
    assert.equal(GAME_TYPES.online, "Online");
    db.close();
    downgrade(file);

    await t.test("an old database is refused at startup with the command to run", () => {
      assert.throws(() => openDatabase(file), /node manage\.mjs upgrade-game-types/);
    });

    await t.test("the upgrade keeps every row, writes a backup copy and allows Online", () => {
      const raw = new DatabaseSync(file);
      assert.throws(() => raw.prepare("INSERT INTO games(date,time,acbl_game_type) VALUES('2026-12-01','11:30','online')").run());
      raw.close();
      const result = upgradeGameTypesFile(file);
      assert.equal(result.changed, true);
      assert.match(readdirSync(directory).join(" "), /club\.sqlite\.before-game-types-/);
      db = openDatabase(file);
      assert.deepEqual(db.prepare("SELECT id,date,name,event_type,acbl_game_type FROM games ORDER BY id").all().map(r => ({ ...r })),
        [{ id: 7, date: "2026-11-02", name: "Monday", event_type: "teams", acbl_game_type: "stac" }, { id: 8, date: "2026-11-09", name: "", event_type: "pairs", acbl_game_type: "club-game" }]);
      assert.equal(db.prepare("SELECT count(*) AS n FROM entries").get().n, 2);
      assert.equal(db.prepare("SELECT count(*) AS n FROM team_members").get().n, 2);
      assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
      db.prepare("UPDATE games SET acbl_game_type='online' WHERE id=8").run();
      assert.equal(db.prepare("SELECT acbl_game_type FROM games WHERE id=8").get().acbl_game_type, "online");
      db.close();
    });

    await t.test("running it again changes nothing", () => {
      const again = upgradeGameTypesFile(file);
      assert.equal(again.changed, false);
      assert.equal(again.games, 2);
    });

    await t.test("manage.mjs upgrade-game-types runs the same upgrade", () => {
      const reset = new DatabaseSync(file); reset.exec("UPDATE games SET acbl_game_type='club-game' WHERE id=8"); reset.close();
      downgrade(file);
      const out = execFileSync(process.execPath, ["manage.mjs", "upgrade-game-types"], { env: { ...process.env, DB_PATH: file }, encoding: "utf8" });
      assert.match(out, /Game types upgraded: 2 games kept/);
    });
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
