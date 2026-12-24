import { test, expect, type Page } from "@playwright/test";
import { setPageView } from "./pages-helpers";
import { closeSettings, openSettings, showTuckedSidebar } from "./helpers/settings";

// KB-17: each sidebar section (its heading and rows) is one Tab stop. Up and Down move between the heading and
// the rows, Right and Left reach a row's own buttons, Home and End go to the ends.
test.use({ viewport: { width: 1280, height: 800 } });

const MS = '.sidebar-group[data-group="manuscript"]';

async function create(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await setPageView(page, false);
}

async function addSection(page: Page, title: string) {
  await showTuckedSidebar(page);
  await page.locator(`${MS} .group-heading`).hover();
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

/** Opening, Alpha, Beta, Gamma; Alpha is the open section. */
async function seed(page: Page, title: string) {
  await create(page, title);
  for (const t of ["Alpha", "Beta", "Gamma"]) await addSection(page, t);
  await showTuckedSidebar(page);
  await page.locator(`${MS} .entry-main`).filter({ hasText: /^Alpha/ }).click();
  await expect(page.locator(`${MS} .entry-row[data-open]`)).toHaveCount(1);
}

const entry = (page: Page, title: string) => page.locator(`${MS} .entry-main`).filter({ hasText: new RegExp("^" + title) });
const focusedText = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    return a?.getAttribute("aria-label") ?? a?.textContent?.trim() ?? "";
  });
/** Where focus is: the section it is in and whether on its rows/heading, its rail, or elsewhere. */
const where = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    if (!a) return "none";
    const group = a.closest(".sidebar-group")?.getAttribute("data-group") ?? "";
    if (a.closest(".spy-rail")) return group + ":rail";
    if (a.closest(".group-heading, .entry-row")) return group + ":list";
    return "outside";
  });
const stopCount = (page: Page, group: string) =>
  page.evaluate(
    (g) =>
      Array.from(document.querySelectorAll(`.sidebar-group[data-group="${g}"] :is(.group-heading, .entry-row) :is(button, input, [tabindex])`))
        .filter((e) => (e as HTMLElement).tabIndex === 0 && (e as HTMLElement).getClientRects().length > 0).length,
    group,
  );

test("Tab visits each section once, then its rail; arrows and Right/Left move inside a section", async ({ page }) => {
  await seed(page, "Sidebar lists");
  await expect(page.locator(`${MS} .spy-rail .spy-line`)).toHaveCount(4);
  expect(await stopCount(page, "manuscript")).toBe(1);
  // Tab from "Find in project": the Manuscript section (its open row), then its rail, then Fragments.
  await page.getByPlaceholder("Find in project").focus();
  await page.keyboard.press("Tab");
  expect(await where(page)).toBe("manuscript:list");
  expect(await focusedText(page)).toBe("Alpha");
  await page.keyboard.press("Tab");
  expect(await where(page)).toBe("manuscript:rail");
  await page.keyboard.press("Tab");
  expect(await where(page)).toBe("fragments:list");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  expect(await focusedText(page)).toBe("Alpha");

  // Up and Down, Home and End.
  await page.keyboard.press("Home");
  await expect(page.locator(`${MS} .group-title`)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  expect(await focusedText(page)).toBe("Opening");
  await page.keyboard.press("End");
  expect(await focusedText(page)).toBe("Gamma");
  await page.keyboard.press("ArrowDown");
  expect(await focusedText(page)).toBe("Gamma");
  await page.keyboard.press("ArrowUp");
  expect(await focusedText(page)).toBe("Beta");

  // Right on a row: More actions, then Open beside; Left comes back.
  await page.keyboard.press("ArrowRight");
  expect(await focusedText(page)).toBe("More actions for Beta");
  await page.keyboard.press("ArrowRight");
  expect(await focusedText(page)).toBe("Open Beta beside");
  await page.keyboard.press("ArrowLeft");
  expect(await focusedText(page)).toBe("More actions for Beta");
  await page.keyboard.press("ArrowLeft");
  expect(await focusedText(page)).toBe("Beta");

  // Right on the heading: New section, then Hide Manuscript.
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  expect(await focusedText(page)).toBe("New section");
  await page.keyboard.press("ArrowRight");
  expect(await focusedText(page)).toBe("Hide Manuscript");

  // After an arrow move (Up to Beta), Tab and Shift+Tab both leave the section, and coming back lands on Beta.
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowUp");
  expect(await focusedText(page)).toBe("Beta");
  await page.keyboard.press("Tab");
  expect(await where(page)).toBe("manuscript:rail");
  await page.keyboard.press("Shift+Tab");
  expect(await focusedText(page)).toBe("Beta");
  await page.keyboard.press("Shift+Tab");
  expect(await where(page)).toBe("outside");
  await page.keyboard.press("Tab");
  expect(await focusedText(page)).toBe("Beta");
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");

  // After a Right, Tab and Shift+Tab both leave the section, and coming back lands on the same button.
  await page.keyboard.press("Tab");
  expect(await where(page)).toBe("manuscript:rail");
  await page.keyboard.press("Shift+Tab");
  expect(await focusedText(page)).toBe("Hide Manuscript");
  await page.keyboard.press("Shift+Tab");
  expect(await where(page)).toBe("outside");
  await page.keyboard.press("Tab");
  expect(await focusedText(page)).toBe("Hide Manuscript");
  expect(await stopCount(page, "manuscript")).toBe(1);
});

test("a collapsed section's stop is its heading", async ({ page }) => {
  await seed(page, "Collapsed stop");
  await page.getByRole("button", { name: "Hide Manuscript" }).click();
  await expect(page.locator(`${MS} .entry-row`)).toHaveCount(0);
  await expect.poll(() => stopCount(page, "manuscript")).toBe(1);
  expect(await page.evaluate((s) => document.querySelector(`${s} .group-heading :is(button)[tabindex="0"]`) !== null, MS)).toBe(true);
});

test("the keys that must survive: Alt+Down moves the row, Shift+F10 menu, Shift+Enter picks, Enter opens", async ({ page }) => {
  await seed(page, "Sidebar keys");
  const order = () => page.locator(`${MS} .entry-main`).allInnerTexts().then((t) => t.map((x) => x.trim()));
  await entry(page, "Beta").focus();
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(order).toEqual(["Opening", "Alpha", "Gamma", "Beta"]);
  await expect(entry(page, "Beta")).toBeFocused();
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(order).toEqual(["Opening", "Alpha", "Beta", "Gamma"]);
  await expect(entry(page, "Beta")).toBeFocused();

  await page.keyboard.press("Shift+F10");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);

  await page.keyboard.press("Shift+Enter");
  await expect(entry(page, "Beta")).toHaveAttribute("aria-selected", "true");

  await entry(page, "Gamma").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText("Gamma");
  await expect(page.locator(`${MS} .entry-row[data-open]`)).toHaveCount(1);
});

test("a search that shows only some rows is walked through those rows alone", async ({ page }) => {
  await seed(page, "Sidebar search keys");
  await page.getByPlaceholder("Find in project").fill("Beta");
  await expect(entry(page, "Gamma")).toHaveCount(0);
  const shown = await page.locator(`${MS} .entry-main`).allInnerTexts();
  expect(shown.length).toBeGreaterThan(0);
  await page.locator(`${MS} .group-title`).focus();
  const visited: string[] = [];
  for (let i = 0; i < shown.length; i++) {
    await page.keyboard.press("ArrowDown");
    visited.push(await focusedText(page));
  }
  expect(visited.map((v) => v.trim())).toEqual(shown.map((s) => s.trim()));
  await page.keyboard.press("ArrowDown");
  expect(await focusedText(page)).toBe(visited[visited.length - 1]);
});

test("arrows move focus only: the open row, the picked rows and the title stay", async ({ page }) => {
  await seed(page, "Sidebar focus only");
  const title = page.getByRole("button", { name: "Rename section" });
  await expect(title).toHaveText("Alpha");
  await entry(page, "Alpha").focus();
  await page.keyboard.press("ArrowDown");
  await expect(entry(page, "Beta")).toBeFocused();
  expect(await entry(page, "Beta").evaluate((el) => el.matches(":focus-visible"))).toBe(true);
  await expect(page.locator(`${MS} .entry-row[data-open] .entry-main`)).toHaveText(/^Alpha/);
  await expect(title).toHaveText("Alpha");
  await expect(page.locator(`${MS} .entry-row[data-open]`)).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(title).toHaveText("Beta");
  await expect(page.locator(`${MS} .entry-row[data-open] .entry-main`)).toHaveText(/^Beta/);

  // Two rows picked, a third open: arrows change neither.
  await entry(page, "Opening").focus();
  await page.keyboard.press("Shift+Enter");
  await entry(page, "Alpha").focus();
  await page.keyboard.press("Shift+Enter");
  const picked = () => page.locator(`${MS} .entry-main[aria-selected="true"]`).allInnerTexts();
  const before = await picked();
  expect(before.length).toBe(2);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  expect(await picked()).toEqual(before);
  await expect(page.locator(`${MS} .entry-row[data-open] .entry-main`)).toHaveText(/^Beta/);
  await expect(title).toHaveText("Beta");
});

// KB-18: the bottom rows (Read, Comments, History, Settings) are one Tab stop.
test("the bottom rows are one Tab stop: Up and Down move between them, Alt+Down moves one, Enter presses", async ({ page }) => {
  await create(page, "Bottom rows keys");
  await showTuckedSidebar(page);
  const bottom = ".sidebar-bottom-groups";
  const titles = page.locator(`${bottom} .group-title`);
  await expect(titles).toHaveCount(4);
  expect(await titles.evaluateAll((els) => els.filter((e) => (e as HTMLElement).tabIndex === 0).length)).toBe(1);
  const at = () => page.evaluate(() => (document.activeElement?.closest("[data-group]") as HTMLElement | null)?.dataset.group ?? "");
  await page.locator(".add-top-section").focus();
  await page.keyboard.press("Tab");
  expect(await at()).toBe("read");
  await page.keyboard.press("ArrowDown");
  expect(await at()).toBe("comments");
  await page.keyboard.press("ArrowDown");
  expect(await at()).toBe("history");
  await page.keyboard.press("ArrowDown");
  expect(await at()).toBe("settings");
  await page.keyboard.press("ArrowDown");
  expect(await at()).toBe("settings");
  await page.keyboard.press("ArrowUp");
  expect(await at()).toBe("history");
  // After an arrow move, Tab and Shift+Tab both leave the rows, and coming back lands on History.
  await page.keyboard.press("Tab");
  expect(await page.evaluate((b) => !!document.activeElement?.closest(b), bottom)).toBe(false);
  await page.keyboard.press("Shift+Tab");
  expect(await at()).toBe("history");
  await page.keyboard.press("Shift+Tab");
  expect(await page.evaluate((b) => !!document.activeElement?.closest(b), bottom)).toBe(false);
  await page.keyboard.press("Tab");
  expect(await at()).toBe("history");
  expect(await titles.evaluateAll((els) => els.filter((e) => (e as HTMLElement).tabIndex === 0).length)).toBe(1);
  // Alt+Down still moves the row and focus stays on it.
  const order = () => page.locator(`${bottom} [data-group]`).evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.group));
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(order).toEqual(["read", "comments", "settings", "history"]);
  expect(await at()).toBe("history");
  // Enter switches comment view on.
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  expect(await at()).toBe("comments");
  await page.keyboard.press("Enter");
  await expect(page.locator(`${bottom} [data-group="comments"] .group-title`)).toHaveAttribute("aria-pressed", "true");
});

// Pictures for the reviewer: "Which row is open, which is picked, which has keyboard focus?"
const SIZES = [{ width: 2560, height: 1415 }, { width: 1240, height: 840 }, { width: 862, height: 682 }, { width: 850, height: 600 }];
for (const size of SIZES) {
  test(`pictures: a row with keyboard focus at ${size.width} x ${size.height}`, async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    await page.setViewportSize(size);
    await seed(page, "Sidebar pictures");
    await entry(page, "Opening").focus();
    await page.keyboard.press("Shift+Enter");
    for (const scheme of ["light", "dark"] as const) {
      for (const palette of ["Plain", "Color"]) {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: palette === "Color" ? "reduce" : "no-preference" });
        const dialog = await openSettings(page, "Appearance");
        await dialog.getByRole("radio", { name: palette, exact: true }).or(dialog.getByRole("button", { name: palette, exact: true })).first().click();
        await closeSettings(page);
        await showTuckedSidebar(page);
        // Reached by keys, as a keyboard writer would: Tab into the section, Home to its heading, then Down to Beta.
        await page.getByPlaceholder("Find in project").focus();
        await page.keyboard.press("Tab");
        expect(await where(page)).toBe("manuscript:list");
        await page.keyboard.press("Home");
        for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowDown");
        await expect(entry(page, "Beta")).toBeFocused();
        expect(await entry(page, "Beta").evaluate((el) => el.matches(":focus-visible"))).toBe(true);
        await page.screenshot({ path: testInfo.outputPath(`row-${size.width}x${size.height}-${scheme}-${palette}-row.png`) });
        await page.keyboard.press("ArrowRight");
        await page.screenshot({ path: testInfo.outputPath(`row-${size.width}x${size.height}-${scheme}-${palette}-more.png`) });
        await page.keyboard.press("ArrowRight");
        await expect(page.getByRole("button", { name: "Open Beta beside" })).toBeFocused();
        await page.screenshot({ path: testInfo.outputPath(`row-${size.width}x${size.height}-${scheme}-${palette}-beside.png`) });
        // KB-18: a bottom row with keyboard focus after ArrowDown.
        await page.locator(".add-top-section").focus();
        await page.keyboard.press("Tab");
        await page.keyboard.press("Home");
        await page.keyboard.press("ArrowDown");
        await expect(page.locator('.sidebar-bottom-groups [data-group="comments"] .group-title')).toBeFocused();
        await page.screenshot({ path: testInfo.outputPath(`row-${size.width}x${size.height}-${scheme}-${palette}-bottom.png`) });
      }
    }
  });
}
