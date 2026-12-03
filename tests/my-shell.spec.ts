import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// MY55: the footer shows the items chosen in Settings, in the order they were turned on; the launch
// setting (Projects, tabs, or resume where I stopped); and the Saved mark opens the health popover below it.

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

test("launch: tabs reopen the last project, resume goes back to the place", async ({ page }) => {
  await create(page, "Resume place");
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Second part");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await editor(page).click();
  await page.keyboard.insertText("Second part opening line.");
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Enter");
    await page.keyboard.insertText(words(30));
  }
  await expect(page.locator(".save-status")).toHaveText("Saved");

  // Tabs: the last project opens again.
  await openSettings(page);
  await page.getByLabel("When Personal Word opens").click();
  await page.getByRole("option", { name: "Reopen the last project and its tabs" }).click();
  await closeSettings(page);
  await page.getByText("Second part", { exact: true }).first().click();
  await expect(editor(page)).toContainText("Second part opening line.");
  await page.reload();
  await expect(editor(page)).toBeVisible();

  // Resume: last project, section, caret and scroll come back.
  await openSettings(page);
  await page.getByLabel("When Personal Word opens").click();
  await page.getByRole("option", { name: "Resume where I stopped" }).click();
  await closeSettings(page);
  await page.getByText("Second part", { exact: true }).first().click();
  await expect(editor(page)).toContainText("Second part opening line.");
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  const scrolled = await page.evaluate(() => {
    const s = document.querySelector<HTMLElement>(".writer-scroll")!;
    s.scrollTop = 400;
    return s.scrollTop;
  });
  expect(scrolled).toBeGreaterThan(0);
  await expect(page.locator(".save-status")).toHaveText("Saved");
  await page.reload();
  await expect(editor(page)).toContainText("Second part opening line.");
  await expect(page.locator(".writer-scroll")).toHaveJSProperty("scrollTop", scrolled);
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

test("resume to a project no longer in the library opens the Projects page with no error", async ({ page }) => {
  await create(page, "Gone soon");
  // Written as the next page starts: the unload of this page saves its own place (and tabs) first,
  // which would otherwise replace the stale place with "Gone soon" and prove nothing.
  await page.addInitScript(() => {
    localStorage.setItem("personal-word.restoreTabs", JSON.stringify("resume"));
    localStorage.setItem("personal-word.resume", JSON.stringify({ projectId: "no-such-project", sectionId: "x", caret: 3, scrollTop: 20 }));
    localStorage.removeItem("personal-word.tabs");
  });
  await page.reload();
  await expect(page.locator(".library")).toBeVisible();
  await expect(page.locator(".project-tab")).toHaveCount(0);
  await expect(page.getByText("not a valid Personal Word project")).toHaveCount(0);
  await expect(page.locator("text=Error:")).toHaveCount(0);
});

test("resume after the project was moved to Trash opens the Projects page and forgets the place", async ({ page }) => {
  await create(page, "Trashed place");
  await page.evaluate(() => localStorage.setItem("personal-word.restoreTabs", JSON.stringify("resume")));
  // The reload saves the place on its way out and resumes into it.
  await page.reload();
  await expect(editor(page)).toBeVisible();
  const placed = await page.evaluate(() => JSON.parse(localStorage.getItem("personal-word.resume") ?? "null"));
  expect(placed?.projectId).toBeTruthy();
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Delete project Trashed place" }).click();
  await expect(page.locator(".notice")).toContainText("Moved to Trash");
  expect(await page.evaluate(() => localStorage.getItem("personal-word.resume"))).toBeNull();
  await page.reload();
  await expect(page.locator(".library")).toBeVisible();
  await expect(page.locator(".project-tab")).toHaveCount(0);
  await expect(page.locator("text=Error:")).toHaveCount(0);
});
