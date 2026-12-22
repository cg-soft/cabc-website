import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("About lists each recent change only once", () => {
  const app = readFileSync(new URL("./public/app.js", import.meta.url), "utf8");
  const block = app.slice(app.indexOf("const WEBSITE_CHANGES = ["), app.indexOf("];", app.indexOf("const WEBSITE_CHANGES = [")));
  const summaries = [...block.matchAll(/\["\d{4}-\d{2}-\d{2}", "(.*)"\]/g)].map(match => match[1]);
  assert.ok(summaries.length > 50);
  assert.deepEqual(summaries.filter((text, i) => summaries.indexOf(text) !== i), []);
});
