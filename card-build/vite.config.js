import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

// The editor page that the club site shows inside a frame (public/card/). Relative asset URLs, so it works at any path.
export default defineConfig({
  base: "./",
  plugins: [vue()],
  build: { outDir: "../public/card", emptyOutDir: true, assetsInlineLimit: 0 },
});
