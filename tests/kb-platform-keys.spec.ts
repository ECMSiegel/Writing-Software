import { expect, test, type Page } from "@playwright/test";
import { offMac } from "./look-surfaces/O17";
import { inside } from "./look-surfaces/types";
import { closeSettings, openSettings } from "./helpers/settings";
import { create } from "./pages-helpers";

// O17: off the Mac every key is shown in words, the key shown is the one that works, and a recorded key is
// stored as the app's own and shown the same way. The browser is told it runs on Windows.
test.use({ viewport: { width: 1440, height: 900 } });
test.beforeEach(({ page }) => offMac(page));

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const palette = (page: Page) => page.getByRole("dialog", { name: "Command palette" });
const MAC_SIGNS = /[⌘⌥⇧⌃↩⇥⎋⌫⌦]/;

async function writing(page: Page) {
  await create(page, "Windows keys");
  await editorOf(page).fill("one two three");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

/** Settings > Shortcuts with the View group open. */
async function viewShortcuts(page: Page) {
  const section = (await openSettings(page, "Shortcuts")).getByRole("region", { name: "Shortcuts" });
  await section.getByRole("button", { name: "View", exact: true }).click();
  return section;
}

async function selectWords(page: Page) {
  await editorOf(page).click();
  await page.keyboard.press("Control+a");
}

test("the keys shown are written in words and do the thing", async ({ page }) => {
  await writing(page);
  const bold = page.locator(".format-bar").getByRole("button", { name: "Bold (Ctrl+B)", exact: true });
  await expect(bold).toBeVisible();
  // K2 replaced native title attributes with the shared tooltip.
  await bold.hover();
  await expect(page.getByRole("tooltip")).toHaveText("Bold (Ctrl+B)");
  await page.getByRole("button", { name: "Snapshot", exact: true }).hover();
  await expect(page.getByRole("tooltip")).toHaveText("Take snapshot (Ctrl+Alt+S)");
  await selectWords(page);
  await page.keyboard.press("Control+b");
  await expect(editorOf(page).locator("strong")).toHaveText("one two three");
  await page.keyboard.press("Control+Shift+x");
  await expect(editorOf(page).locator("s")).toHaveText("one two three");
  await page.keyboard.press("Control+Alt+1");
  await expect(editorOf(page).locator("h1")).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await expect(editorOf(page).locator("h1")).toHaveCount(0);
  await page.keyboard.press("Control+Shift+z");
  await expect(editorOf(page).locator("h1")).toHaveCount(1);

  await page.keyboard.press("Control+Shift+p");
  await expect(palette(page)).toBeVisible();
  const hints = await palette(page).locator(".command-palette-hint").allTextContents();
  expect(hints).toContain("Ctrl+B");
  expect(hints.join(" ")).not.toMatch(MAC_SIGNS);
});

test("a recorded key is shown in words, stored as the app's key, and runs", async ({ page }) => {
  await writing(page);
  const section = await viewShortcuts(page);
  const row = section.locator('li[data-shortcut="toggleSidebar"]');
  await row.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("j");
  await expect(row.locator(".shortcut-clash")).toContainText("Add Ctrl or Alt to that shortcut.");
  await page.keyboard.press("Control+Shift+j");
  await expect(row.locator(".shortcut-chord")).toHaveText("Ctrl+Shift+J");
  await expect(row.locator(".shortcut-clash")).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("folio.workspace.shortcuts")!))).toEqual({
    toggleSidebar: { key: "j", meta: true, shift: true },
  });
  expect((await section.locator(".shortcut-chord").allTextContents()).join(" ")).not.toMatch(MAC_SIGNS);

  await closeSettings(page);
  const sidebar = page.locator(".sidebar-shell");
  await expect(sidebar).toHaveClass(/is-pinned/);
  await page.keyboard.press("Control+Shift+j");
  await expect(sidebar).toHaveClass(/is-overlay/);
});

test("in More formatting on a narrow window the key is in words, whole, inside its row", async ({ page }) => {
  await page.setViewportSize({ width: 850, height: 600 });
  await writing(page);
  await page.locator(".format-bar").getByRole("button", { name: "More formatting", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "More formatting" });
  await expect(panel.locator(".popover-shortcut")).toHaveText(["Ctrl+Shift+F"]);
  const row = panel.locator("button:has(.popover-shortcut)");
  expect(await inside(page, ['[role="dialog"] button:has(.popover-shortcut)', '[role="dialog"] .popover-shortcut'])).toEqual([]);
  const [hint, box] = await Promise.all([panel.locator(".popover-shortcut").boundingBox(), row.boundingBox()]);
  expect(hint!.x + hint!.width).toBeLessThanOrEqual(box!.x + box!.width + 0.5);
});

test("a key some browsers keep is saved, and its row says it may not work everywhere", async ({ page }) => {
  await writing(page);
  const section = await viewShortcuts(page);
  const other = section.locator('li[data-shortcut="toggleSidebar"]');
  await other.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Control+Alt+5");
  await expect(other.locator(".shortcut-chord")).toHaveText("Ctrl+Alt+5");
  await expect(section.locator(".shortcut-clash")).toHaveCount(0);
  await section.getByRole("button", { name: "File", exact: true }).click();
  const row = section.locator('li[data-shortcut="newSection"]');
  await row.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Control+Shift+n");
  await expect(row.locator(".shortcut-chord")).toHaveText("Ctrl+Shift+N");
  await expect(row.locator(".shortcut-clash")).toHaveText(
    "Some browsers keep Ctrl+Shift+N for themselves, so it may not work everywhere.");
  await expect(row.getByRole("button", { name: "Change" })).toBeVisible();
});
