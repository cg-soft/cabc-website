import { HttpError } from "./db.mjs";

// ACBL game type: a label that is separate from event_type (pairs or teams), so it
// applies to both. The column is added by the explicit game-types migration.
export const DEFAULT_GAME_TYPE = "club-game";
export const GAME_TYPES = Object.freeze({
  "club-game": "Club Game",
  "club-championship": "Club Championship",
  "club-appreciation": "Club Appreciation",
  charity: "Charity",
  stac: "STaC",
  "royal-stac": "Royal STaC",
  "club-membership": "Club Membership Game",
  "junior-fund": "Junior Fund",
  "educational-foundation": "Educational Foundation",
  "grass-roots-fund": "Grass Roots FUNd",
  "international-fund": "International Fund",
  "inter-club-championship": "Inter-Club Championship",
  "unit-championship": "Unit Championship",
  "acbl-wide": "ACBL-wide Game"
});
export const gameTypesAvailable = db => db.prepare("PRAGMA table_info(games)").all().some(column => column.name === "acbl_game_type");
export function installGameTypes(db) {
  // Caller holds a write transaction; used only for init and the explicit migration.
  const existing = db.prepare("PRAGMA table_info(games)").all().find(column => column.name === "acbl_game_type");
  if (existing) {
    if (existing.type.toUpperCase() !== "TEXT") throw new Error("Existing games.acbl_game_type requires manual review.");
    return false;
  }
  const list = Object.keys(GAME_TYPES).map(key => `'${key}'`).join(",");
  db.exec(`ALTER TABLE games ADD COLUMN acbl_game_type TEXT NOT NULL DEFAULT '${DEFAULT_GAME_TYPE}' CHECK(acbl_game_type IN (${list}))`);
  return true;
}
export function cleanGameType(value) {
  if (typeof value !== "string" || !Object.hasOwn(GAME_TYPES, value))
    throw new HttpError(400, "Choose one of the listed ACBL game types.");
  return value;
}
// Plain club games stay unlabelled; every other type gets a visible name.
export const gameTypeLabel = game => game?.acbl_game_type && game.acbl_game_type !== DEFAULT_GAME_TYPE && GAME_TYPES[game.acbl_game_type] || "";
export function gameTitle(game, fallback = "Club game") {
  const label = gameTypeLabel(game);
  return game.name ? (label ? `${game.name} (${label})` : game.name) : (label || fallback);
}
