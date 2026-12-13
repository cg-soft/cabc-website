import { HttpError } from "./db.mjs";

// ACBL game type: a label that is separate from event_type (pairs or teams), so it
// applies to both. The column and its CHECK list are in schema.sql and must match.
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
  "acbl-wide": "ACBL-wide Game",
  online: "Online"
});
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
