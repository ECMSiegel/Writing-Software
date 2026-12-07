import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// MY55: the footer shows the items chosen in Settings, in the order they were turned on; the launch
// setting (Projects or tabs); and the Saved mark opens the health popover below it.

const SHOTS = process.env.MY_SHOTS;
const SCHEME = process.env.MY_SCHEME === "dark" ? "dark" : "light";

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });

// Settings is a page of its own: open it from the sidebar, leave it by the Manuscript row.
async function openSettings(page: Page) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("tablist", { name: "Settings tabs" })).toBeVisible();
}
async function closeSettings(page: Page) {
  await page.getByRole("button", { name: "Manuscript", exact: true }).click();
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}-${SCHEME}.png` });
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: SCHEME });
});

test("footer items chosen in Settings show in the order they were turned on", async ({ page }) => {
  await create(page, "Footer order");
  await editor(page).click();
  await page.keyboard.insertText(words(251));
  const footer = page.locator(".pane-footer").first();
  await expect(footer).toHaveText(/251 words/);
  await expect(footer).not.toContainText("min read");

  await openSettings(page);
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  await page.getByLabel("Reading time (250 words a minute)").check();
  await page.getByLabel("Words selected (only while text is selected)").check();
  await closeSettings(page);

  // Reading time was turned on first, so it follows the word count; the selection count is hidden until text is selected.
  await expect(footer).toHaveText(/251 words\s*2 min read/);
  await expect(footer).not.toContainText("selected");
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+a");
  await expect(footer).toHaveText(/251 words\s*2 min read\s*251 selected/);
  await shot(page, "footer");
});

test("launch: the Projects page is the default", async ({ page }) => {
  await create(page, "Launch default");
  await page.reload();
  await expect(page.locator(".library")).toBeVisible();
});

test("launch: tabs reopen the last project; the Launch row offers two choices", async ({ page }) => {
  await create(page, "Tabs place");
  await expect(page.locator(".save-status")).toHaveText("Saved");
  await openSettings(page);
  await page.getByLabel("When Personal Word opens").click();
  await expect(page.getByRole("option")).toHaveText(["Show the Projects page", "Reopen the last project and its tabs"]);
  await page.getByRole("option", { name: "Reopen the last project and its tabs" }).click();
  await closeSettings(page);
  await page.reload();
  await expect(editor(page)).toBeVisible();
});

test("the Saved mark opens the storage health popover just below it, inside the window", async ({ page }) => {
  await create(page, "Health popover");
  const mark = page.locator(".save-status");
  await expect(mark).toHaveText("Saved");
  await mark.click();
  const popover = page.getByRole("dialog", { name: "Storage health" });
  await expect(popover).toBeVisible();
  await expect(popover).toContainText("Last saved");
  const anchor = await mark.boundingBox();
  const box = await popover.boundingBox();
  const viewport = page.viewportSize()!;
  expect(anchor).not.toBeNull();
  expect(box).not.toBeNull();
  expect(box!.y).toBeCloseTo(anchor!.y + anchor!.height + 4, 0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
  await shot(page, "health-popover");
  await page.keyboard.press("Escape");
  await expect(popover).toHaveCount(0);
});

test("Words this session counts a project created in this run from its first word", async ({ page }) => {
  await create(page, "Session count");
  await openSettings(page);
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  await page.getByLabel("Words this session", { exact: true }).check();
  await closeSettings(page);
  await editor(page).click();
  await page.keyboard.insertText(words(12));
  const footer = page.locator(".pane-footer").first();
  await expect(footer).toContainText("12 this session");
  await page.getByRole("button", { name: "Manuscript", exact: true }).click();
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.insertText(" " + words(3));
  await expect(footer).toContainText("15 this session");
});

test("the health popover stays below the Saved mark in a 900 by 600 window", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 });
  await create(page, "Health small");
  const mark = page.locator(".save-status");
  await expect(mark).toHaveText("Saved");
  await mark.click();
  const popover = page.getByRole("dialog", { name: "Storage health" });
  await expect(popover).toBeVisible();
  const anchor = await mark.boundingBox();
  const box = await popover.boundingBox();
  expect(anchor).not.toBeNull();
  expect(box).not.toBeNull();
  expect(box!.y).toBeCloseTo(anchor!.y + anchor!.height + 4, 0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(600);
  await shot(page, "health-popover-900x600");
  await page.keyboard.press("Escape");
  await expect(popover).toHaveCount(0);
});

test("a stored resume choice opens the Projects page and nothing reopens a section", async ({ page }) => {
  await create(page, "Old resume");
  // Written as the next page starts, so the unload of this page cannot replace it.
  await page.addInitScript(() => {
    localStorage.setItem("personal-word.restoreTabs", JSON.stringify("resume"));
    localStorage.removeItem("personal-word.tabs");
  });
  await page.reload();
  await expect(page.locator(".library")).toBeVisible();
  await expect(page.locator(".project-tab")).toHaveCount(0);
  await expect(page.locator("text=Error:")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("personal-word.restoreTabs"))).toBe(JSON.stringify("resume"));
  expect(await page.evaluate(() => localStorage.getItem("personal-word.resume"))).toBeNull();
});
