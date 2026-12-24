import { mkdir } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { closeSettings, openSettings, openList } from "./helpers/settings";

// MY55b: the footer items in Settings > Writing > Footer can be put in order, by drag or by keyboard.
// The footer shows them in that order, and the order survives a reload.

const SHOTS = process.env.MY_SHOTS;
const SCHEME = process.env.MY_SCHEME === "dark" ? "dark" : "light";

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });

async function openFooterSettings(page: Page) {
  await openSettings(page, "Writing");
  await openList(page, "footer.items");
}

/** The list is shut first: a press outside it, the X too, only shuts the list. */
async function closeFooterSettings(page: Page) {
  await page.keyboard.press("Escape");
  await closeSettings(page);
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}-${SCHEME}.png` });
}

/** Real pointer drag from the middle of a row (its body, not the checkbox) to the top half of another row. */
async function dragRow(page: Page, from: Locator, to: Locator) {
  const f = await from.boundingBox();
  const t = await to.boundingBox();
  if (!f || !t) throw new Error("footer row not laid out");
  const x = f.x + f.width / 2;
  const y = f.y + f.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 12, { steps: 4 });
  await page.mouse.move(t.x + t.width / 2, t.y + 4, { steps: 12 });
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: SCHEME });
});

test("dragging a footer item in Settings changes the footer order", async ({ page }) => {
  await create(page, "Footer drag order");
  await editor(page).click();
  await page.keyboard.insertText(words(251));
  const footer = page.locator(".pane-footer").first();
  await expect(footer).toHaveText(/251 words/);

  await openFooterSettings(page);
  await page.getByLabel("Reading time (250 words a minute)").check();
  const reading = page.locator('[data-footer-item="readingTime"]');
  const wordCount = page.locator('[data-footer-item="words"]');
  await dragRow(page, reading, wordCount);
  await shot(page, "footer-order-mid-drag");
  await page.mouse.up();

  await expect(footer).toHaveText(/2 min read\s*251 words/);
  expect(await page.locator(".pane-footer > *").filter({ hasNotText: /page \d+ of \d+/i }).allInnerTexts()).toEqual(["2 min read", "251 words"]);
  await closeFooterSettings(page);
  await expect(footer).toHaveText(/2 min read\s*251 words/);
  await shot(page, "footer-order");
});

test("Alt+Arrow on a footer item in Settings changes the footer order from the keyboard", async ({ page }) => {
  await create(page, "Footer key order");
  await editor(page).click();
  await page.keyboard.insertText(words(251));
  const footer = page.locator(".pane-footer").first();

  await openFooterSettings(page);
  await page.getByLabel("Reading time (250 words a minute)").check();
  const box = page.getByLabel("Reading time (250 words a minute)");
  await box.focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(page.locator('[data-footer-item="readingTime"] input')).toBeFocused();
  await closeFooterSettings(page);
  await expect(footer).toHaveText(/2 min read\s*251 words/);
});

test("the footer order survives a reload", async ({ page }) => {
  await create(page, "Footer reload order");
  await editor(page).click();
  await page.keyboard.insertText(words(251));

  await openFooterSettings(page);
  await page.getByLabel("Reading time (250 words a minute)").check();
  await page.getByLabel("Reading time (250 words a minute)").focus();
  await page.keyboard.press("Alt+ArrowUp");
  await closeFooterSettings(page);

  await page.reload();
  await page.getByText("Footer reload order", { exact: true }).first().click();
  await expect(page.locator(".pane-footer").first()).toHaveText(/2 min read\s*251 words/);
});

test("Space on a footer item checkbox keeps focus on it, and every checkbox shares one left edge", async ({ page }) => {
  const size = page.viewportSize();
  await page.setViewportSize({ width: 900, height: size?.height ?? 800 });
  await create(page, "Footer focus");
  await openFooterSettings(page);
  const reading = page.locator('[data-footer-item="readingTime"] input');
  const wordCount = page.locator('[data-footer-item="words"] input');

  await reading.focus();
  await page.keyboard.press("Space");
  await expect(reading).toBeChecked();
  await expect(reading).toBeFocused();
  await page.keyboard.press("Space");
  await expect(reading).not.toBeChecked();
  await expect(reading).toBeFocused();

  // Reading time is off again, Words is on: the two checkboxes start at the same x.
  const a = await reading.boundingBox();
  const b = await wordCount.boundingBox();
  if (!a || !b) throw new Error("footer checkboxes not laid out");
  expect(Math.abs(a.x - b.x)).toBeLessThan(1);
  // Focus scrolled the Footer heading and the "Footer items" line under the tabs: bring them back for the shot.
  await page.locator('[data-setting="footer.items"]').evaluate((el) => el.closest(".settings-section")?.scrollIntoView());
  await shot(page, "footer-settings-900");
});
