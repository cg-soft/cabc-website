<template>
  <div class="app">
    <p v-if="problem" class="problem" role="alert">{{ problem }}</p>
    <ConventionCardEditor v-else-if="storage" embedded simple :storage="storage" @deleted="leave" />
  </div>
</template>

<script setup>
import { markRaw, onMounted, ref, shallowRef } from "vue";
import ConventionCardEditor from "@bridge-craftwork/convention-card/web/src/editor/ConventionCardEditor.vue";
import { useCardEditor } from "@bridge-craftwork/convention-card/web/src/editor/useCardEditor.js";
import { createStorage } from "./storage.js";
import { host, cardId } from "./host.js";

const storage = shallowRef(null);
const problem = ref("");

// The page around this frame lists the cards; deleting the open card goes back to that list.
function leave() { host.closeEditor(); }

onMounted(async () => {
  const user = await host.user();
  if (!user) { problem.value = "Open convention cards from the club site."; return; }
  const adapter = markRaw(createStorage(user));
  const editor = useCardEditor(adapter);
  try {
    // Load the routed card before the editor mounts, so it does not look for a default card.
    const id = cardId();
    if (id) await editor.switchCard(id);
    storage.value = adapter;
  } catch (error) { problem.value = error.message || "The card could not be opened."; }
});
</script>

<style scoped>
.app { max-width: var(--max-width); margin: 0 auto; padding: 8px 12px 32px; }
.problem { padding: 12px; background: #fee2e2; border-radius: 8px; }
</style>
