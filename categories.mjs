import { HttpError } from "./db.mjs";

// Pair-game categories. event_type still decides how a date works (pairs or teams);
// the category only labels pairs dates. The column is added by an explicit migration.
export const DEFAULT_CATEGORY = "club-game";
export const CATEGORIES = Object.freeze({
  "club-game": "Club game",
  championship: "Club championship",
  appreciation: "Club appreciation game",
  stac: "STAC"
});
export const categoriesAvailable = db => db.prepare("PRAGMA table_info(games)").all().some(column => column.name === "category");
export function installCategories(db) {
  // Caller holds a write transaction; used only for init and the explicit migration.
  const existing = db.prepare("PRAGMA table_info(games)").all().find(column => column.name === "category");
  if (existing) {
    if (existing.type.toUpperCase() !== "TEXT") throw new Error("Existing games.category requires manual review.");
    return false;
  }
  const list = Object.keys(CATEGORIES).map(key => `'${key}'`).join(",");
  db.exec(`ALTER TABLE games ADD COLUMN category TEXT NOT NULL DEFAULT '${DEFAULT_CATEGORY}' CHECK(category IN (${list}))`);
  return true;
}
export function cleanCategory(value) {
  if (typeof value !== "string" || !Object.hasOwn(CATEGORIES, value))
    throw new HttpError(400, "Choose Club game, Club championship, Club appreciation game or STAC.");
  return value;
}
// Non-default pair categories get a visible label; plain club games stay unlabelled.
export const categoryLabel = game => game?.event_type !== "teams" && game?.category && game.category !== DEFAULT_CATEGORY && CATEGORIES[game.category] || "";
export function gameTitle(game, fallback = "Club game") {
  const label = categoryLabel({ ...game, event_type: game.event_type ?? "pairs" });
  return game.name ? (label ? `${game.name} (${label})` : game.name) : (label || fallback);
}
