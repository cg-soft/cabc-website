// Real-browser smoke test: drives the two-pane views, Game Types editing, the roster and the sticky layout in Chromium.
// Needs Playwright with a Chromium build; without them the test is skipped, so npm test still runs anywhere.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import os from "node:os";
import path from "node:path";
import { createApp } from "./server.mjs";
import { openDatabase } from "./db.mjs";

let chromium;
try { ({ chromium } = await import("playwright")); } catch { /* optional */ }

const TODAY = "2026-10-24";
test("browser smoke test: two-pane views, game editing, roster, sticky layout", { timeout: 240000 }, async (t) => {
  if (!chromium) return t.skip("Playwright is not installed");
  let browser;
  try { browser = await chromium.launch(); } catch (error) { return t.skip(`Chromium is not available: ${error.message.split("\n")[0]}`); }
  const directory = mkdtempSync(path.join(os.tmpdir(), "cabc-browser-test-"));
  const filename = path.join(directory, "preview.sqlite");
  execFileSync(process.execPath, ["manage.mjs", "preview"], { env: { ...process.env, DB_PATH: filename, PREVIEW_TODAY: TODAY }, stdio: "ignore" });
  const db = openDatabase(filename);
  // Extra Monday and Thursday dates so the lists are long enough to scroll, and two dates registered for the signed-in administrator.
  for (let day = new Date("2026-11-02T12:00:00Z"); day < new Date("2027-03-01T12:00:00Z"); day = new Date(day.valueOf() + 86400000)) {
    if (![1, 4].includes(day.getUTCDay())) continue;
    db.prepare("INSERT OR IGNORE INTO games(date,time) VALUES(?,'11:30')").run(day.toISOString().slice(0, 10));
  }
  const adminId = db.prepare("SELECT id FROM members WHERE email='admin@preview.invalid'").get().id;
  for (const game of db.prepare("SELECT id FROM games WHERE date>? ORDER BY date LIMIT 2 OFFSET 3").all(TODAY))
    db.prepare("INSERT OR IGNORE INTO entries VALUES(?,?,NULL)").run(game.id, adminId);
  const server = createApp({ db, preview: true, previewToday: TODAY });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}/`;
  try {
    for (const width of [375, 1280]) {
      await t.test(`${width}px wide`, async (t) => {
        const page = await browser.newPage({ viewport: { width, height: 800 } });
        const problems = [];
        page.on("pageerror", error => problems.push(error.message));
        page.on("console", message => { if (message.type() === "error") problems.push(message.text()); });
        const view = (label) => page.selectOption("select[data-view]", { label }).then(() => page.waitForTimeout(500));
        const calendarText = () => page.locator("#calendar-content").innerText();
        const detailText = () => page.locator(".open-detail").innerText();
        try {
          await page.goto(origin);
          await page.click("text=Login"); await page.click('[data-action="preview-admin"]');
          await page.waitForSelector("select[data-view]");

          await t.test("two-pane views show a dance card for the chosen date", async () => {
            for (const label of ["Open Dates", "My Own Dates"]) {
              await view(label);
              await page.locator('[data-action="pane-select"]').first().click();
              await page.waitForTimeout(400);
              assert.match(await detailText(), /DANCE CARD/i, label);
            }
          });

          await t.test("Print loads the print module and builds the sheet", async () => {
            await page.evaluate(() => { window.print = () => { window.__printed = document.querySelectorAll(".dancecard-print .dc-page").length; window.__printTitle = document.title; }; });
            for (const label of ["My Own Dates", "Game Types"]) {
              await view(label);
              await page.evaluate(() => { window.__printed = 0; });
              await page.locator('[data-action="print-dancecard"]').first().click();
              await page.waitForFunction(() => window.__printed > 0, null, { timeout: 5000 });
              assert.ok(await page.locator(".dancecard-print .dc-title").first().innerText(), label);
              assert.match(await page.evaluate(() => window.__printTitle), /^CABC .+ for \d{4}$/, label);
            }
          });

          await t.test("Documents: page opens and the upload form can be filled and cancelled", async () => {
            await view("Documents");
            await page.waitForSelector("#documents-content:not([aria-busy])");
            await page.click('[data-action="upload-document"]');
            await page.waitForSelector("#document-form");
            await page.fill('#document-form [name="title"]', "Smoke");
            await page.locator('dialog [data-action="close-dialog"]').last().click();
            await page.waitForTimeout(300);
            assert.equal(await page.locator("#document-form").count(), 0);
          });

          await t.test("Game Types: cancel, save and delete in the edit pane", async () => {
            await view("Game Types");
            const rows = () => page.locator('[data-action="pane-select"]').count();
            const before = await rows();
            await page.locator('[data-action="pane-select"]').first().click();
            await page.waitForSelector("#edit-game-form");
            await page.locator('.open-detail [data-action="edit-cancel"]:visible').first().click();
            await page.waitForTimeout(300);
            assert.equal(await page.locator("#edit-game-form").count(), 0, "cancel closes the form");
            assert.equal(await rows(), before);
            await page.locator('[data-action="pane-select"]').first().click();
            await page.waitForSelector("#edit-game-form");
            await page.fill('#edit-game-form [name="name"]', "Smoke Test Game");
            await page.click('#edit-game-form button[type="submit"]');
            await page.waitForTimeout(1200);
            assert.match(await calendarText(), /Smoke Test Game/, "save shows the new name");
            await page.click('[data-action="delete-from-edit"]');
            await page.locator("dialog button", { hasText: /^Delete/ }).last().click();
            await page.waitForTimeout(1200);
            assert.doesNotMatch(await calendarText(), /Smoke Test Game/, "delete removes the game");
            assert.equal(await rows(), before - 1);
          });

          await t.test("roster card, Find dates together and log out", async () => {
            await view("Roster");
            const all = await page.locator('[data-action="roster-select"]').count();
            await page.fill("input[data-roster-search]", "zzzz-no-such-member");
            assert.equal(await page.locator('[data-action="roster-select"]').count(), 0, "search narrows the list");
            await page.fill("input[data-roster-search]", "");
            assert.equal(await page.locator('[data-action="roster-select"]').count(), all, "clearing the search restores it");
            await page.locator('[data-action="roster-select"]').first().click();
            await page.waitForTimeout(500);
            assert.match(await page.locator("#roster-detail").innerText(), /@/);
            await page.locator('[data-action="find-dates-together"]').first().click();
            await page.waitForTimeout(800);
            assert.equal(await page.locator("select[data-view]").inputValue(), "open");
            await page.locator('[data-action="logout"]').first().click();
            await page.waitForTimeout(600);
            assert.equal(await page.evaluate(() => location.hash), "#login");
          });

          await t.test("layout stays put while the list scrolls", async () => {
            await page.click("text=Login").catch(() => {}); await page.click('[data-action="preview-admin"]');
            await page.waitForSelector("select[data-view]");
            await view("Open Dates");
            await page.locator('[data-action="pane-select"]').first().click();
            await page.waitForTimeout(500);
            await page.evaluate(() => window.scrollTo(0, 0));
            const top = (selector) => page.locator(selector).first().evaluate(el => Math.round(el.getBoundingClientRect().top));
            const headerBefore = await top("select[data-view]");
            const scrollable = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
            assert.ok(scrollable > 300, "the page is long enough to scroll");
            await page.evaluate(() => window.scrollTo(0, 300));
            await page.waitForTimeout(300);
            assert.equal(await top("select[data-view]"), headerBefore, "the View selector stays in place");
            if (width > 800) {
              const pane = await top(".open-detail");
              assert.ok(pane >= 0 && pane < 200, `the right pane stays in view (top ${pane})`);
            }
          });
          assert.deepEqual(problems, []);
        } finally { await page.close(); }
      });
    }
  } finally {
    await browser.close(); server.close(); db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
