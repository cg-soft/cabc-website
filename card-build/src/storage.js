// Storage adapter for the club site (the shape is described at the top of the editor's useCardEditor.js).
// The page around this frame (public/cards-page.mjs) shares its signed-in session by message (see host.js).
import { ref } from "vue";
import { host, cardId } from "./host.js";
import STARTER from "@bridge-craftwork/convention-card/web/src/cards/2-1-intermediate.json";

const clone = value => JSON.parse(JSON.stringify(value));

// The editor wants the card in its own field names; a new card has no data yet and starts as the 2/1 starter.
const shape = card => ({
  id: String(card.id), name: card.name, description: card.description, owner_id: card.ownerId, version: card.version,
  // An administrator who is neither owner nor editor can manage the card like an owner.
  role: card.role === "admin" ? "owner" : card.role, visibility: "members", can_edit: card.canEdit,
  card_data: card.cardData ? card.cardData : starter(card.name), updated_at: card.updatedAt, updated_by: card.updatedByName,
});
// A new card starts as the 2/1 card with the pair's names already in its Names box.
const starter = name => { const data = clone(STARTER); data.metadata = { ...data.metadata, partner_names: name }; return data; };
const route = id => `/convention-cards/${encodeURIComponent(id)}`;

export function createStorage(user) {
  return {
    user: ref(user),
    async loadDefault() {
      const id = cardId();
      if (!id) throw new Error("Choose a card from the list.");
      return this.load(id);
    },
    async load(id) { return shape((await host.api(route(id))).card); },
    // One card per pair, opened from the club site: the editor has no card list or picker of its own.
    async listLinks() { return []; },
    canEdit: card => !!card?.can_edit,
    async save(card, cardData) {
      try {
        await host.api(route(card.id), "PUT", { version: card.version, cardData });
      } catch (error) {
        if (error.status === 409 && error.data?.conflict) error.conflict = error.data.conflict;
        throw error;
      }
    },
    async overwrite(id, { name, description, cardData }) {
      const { card } = await host.api(route(id));
      await host.api(route(id), "PUT", { version: card.version, name, description, cardData });
    },
    async create({ name, description, cardData }) {
      return String((await host.api("/convention-cards", "POST", { name, description, cardData })).card.id);
    },
    async remove(id) { await host.api(route(id), "DELETE", {}); },
  };
}
