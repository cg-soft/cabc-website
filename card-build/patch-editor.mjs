// The club keeps one card per pair, so the editor's own card management (New, Duplicate, Rename, Delete, the card
// picker) and its two PDF buttons that printing already covers are switched off by a new "simple" property, and the
// ACBL Classic view is the default. The pair's cards are created and deleted on the club site's Convention cards page.
// This edits the installed copy of the editor before each build and stops loudly if the editor has changed shape.
import { readFileSync, writeFileSync } from "node:fs";

// The ACBL form view adds its own @font-face rules with a script-made style element; the site refuses those (see src/fonts.css).
const formView = new URL("./node_modules/@bridge-craftwork/convention-card/web/src/editor/components/FormView.vue", import.meta.url);
let form = readFileSync(formView, "utf8");
const inject = "if (typeof document !== 'undefined' && !document.getElementById('form-view-fonts')) {";
if (!form.includes("/* club-fonts */")) {
  if (form.split(inject).length !== 2) throw new Error("Editor patch: the form view's font injection was not found");
  writeFileSync(formView, form.replace(inject, "if (false /* club-fonts */) {"));
}

const file = new URL("./node_modules/@bridge-craftwork/convention-card/web/src/editor/ConventionCardEditor.vue", import.meta.url);
let source = readFileSync(file, "utf8");
if (source.includes("/* club-simple */")) { console.log("Editor already patched."); process.exit(0); }

const change = (from, to) => {
  if (source.split(from).length !== 2) throw new Error(`Editor patch: expected exactly one match for: ${from}`);
  source = source.replace(from, to);
};
change("  embedded: { type: Boolean, default: false },", "  embedded: { type: Boolean, default: false },\n  simple: { type: Boolean, default: false }, /* club-simple */");
change('v-if="isAuthed"\n          class="btn"\n          @click="onNewCard"', 'v-if="isAuthed && !simple"\n          class="btn"\n          @click="onNewCard"');
change('v-if="isAuthed && currentCard"\n          class="btn"\n          @click="onDuplicate"', 'v-if="isAuthed && currentCard && !simple"\n          class="btn"\n          @click="onDuplicate"');
change('v-if="canEdit && !isSystemCard"\n          class="btn"\n          @click="onRename"', 'v-if="canEdit && !isSystemCard && !simple"\n          class="btn"\n          @click="onRename"');
change('v-if="cc.canDelete.value"', 'v-if="cc.canDelete.value && !simple"');
change('<button\n          class="btn"\n          :disabled="!currentCard || cardLoading"\n          title="Open the card as a PDF in a new tab', '<button\n          v-if="!simple"\n          class="btn"\n          :disabled="!currentCard || cardLoading"\n          title="Open the card as a PDF in a new tab');
change('<button\n          class="btn"\n          :disabled="!canExport"\n          :title="isDirty ? SAVE_FIRST : \'Download the card as a PDF.', '<button\n          v-if="!simple"\n          class="btn"\n          :disabled="!canExport"\n          :title="isDirty ? SAVE_FIRST : \'Download the card as a PDF.');
change("You can look at this card but not change it. Duplicate it to make a copy of your own.", "You can look at this card but not change it.");
change("return VIEWS.some(x => x.id === v) ? v : 'guided' } catch { return 'guided' }", "return VIEWS.some(x => x.id === v) ? v : 'classic' } catch { return 'classic' }");
writeFileSync(file, source);
console.log("Editor patched.");
