import { createApp } from "vue";
import { setAssetLoader, TEMPLATE_FILES } from "@bridge-craftwork/convention-card/js/assets.js";
import classicUrl from "@bridge-craftwork/convention-card/assets/templates/acbl-classic-2023.pdf?url";
import newUrl from "@bridge-craftwork/convention-card/assets/templates/acbl-new.pdf?url";
import fontUrl from "@bridge-craftwork/convention-card/assets/fonts/BarlowCondensed-Regular.ttf?url";
import boldFontUrl from "@bridge-craftwork/convention-card/assets/fonts/BarlowCondensed-SemiBold.ttf?url";
import App from "./App.vue";
import "./fonts.css";
import "@bridge-craftwork/convention-card/web/src/tokens.css";

// The PDF export's template and fonts are fetched only when someone exports.
const TEMPLATE_URLS = { classic: classicUrl, new: newUrl };
async function bytes(url, what) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${what} (${res.status})`);
  return res.arrayBuffer();
}
setAssetLoader({
  template: name => bytes(TEMPLATE_URLS[name], `the ACBL ${TEMPLATE_FILES[name]} template`),
  font: () => bytes(fontUrl, "the condensed field font"),
  boldFont: () => bytes(boldFontUrl, "the semibold field font"),
});

createApp(App).mount("#app");
