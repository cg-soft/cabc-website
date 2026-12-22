import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("./public/style.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/@charset[^;]*;/g, "");
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selectors: selector.split(",").map(s => s.trim()), body }));
// Rules that style a header itself, not things inside it or its ::before and ::after.
const headers = rules.filter(rule => rule.selectors.some(selector => /summary(?![\w-])(:[a-z-]+|\[[^\]]*\])*$/.test(selector.replace(/::.*$/, " x"))));

test("one shared rule gives every unfold header its triangle", () => {
  const shared = rules.find(rule => rule.selectors.length === 1 && rule.selectors[0] === "summary");
  assert.ok(shared, "a plain summary rule exists");
  for (const part of ["display:list-item", "cursor:pointer", "min-height:44px"]) assert.ok(shared.body.includes(part), part);
  assert.ok(headers.length >= 6, "the area rules are being checked");
});

test("no area removes the triangle from an unfold header", () => {
  for (const rule of headers) {
    const display = /(?:^|;)\s*display\s*:\s*([^;]+)/.exec(rule.body)?.[1].trim();
    assert.ok(!display || display === "list-item", `${rule.selectors}: display:${display} hides the triangle`);
    assert.doesNotMatch(rule.body, /list-style(-type)?\s*:\s*none/, String(rule.selectors));
  }
  assert.doesNotMatch(css, /summary[^{}]*::(-webkit-details-)?(details-)?marker[^{}]*\{[^}]*(display\s*:\s*none|content\s*:\s*(""|none))/);
});
