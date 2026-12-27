import { expect, test, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { seedSections, settleView } from "./helpers/sectionScroll";

// TABFIND: with Scroll through sections on, Tab out of the find bar went on to the first section's editor. The bar
// belongs to the section with the keyboard, so it went away, the view jumped and the next letter was typed there.
// The stops at the ends of the sections (tests/stack-tab.spec.ts) now lead back to the section searched.

// A writer's plain Tab passes over buttons in WebKit; Option+Tab stops at them there, as plain Tab does in Chromium
// (and in the Mac app when macOS's "Keyboard navigation" is on).
const webkit = process.env.PW_BROWSER === "webkit";
const TABS = webkit ? ["Tab", "Alt+Tab"] : ["Tab"];

const editorOf = (page: Page, n: number) => page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true });
const box = (page: Page, name: string) => page.getByRole("search", { name: "Find in this section" }).getByRole("textbox", { name, exact: true });
const scrollTop = (page: Page) => page.locator(".writer-scroll").evaluate((el) => el.scrollTop);
const inBar = (page: Page) => page.evaluate(() => !!document.activeElement?.closest(".find-bar"));

/** Three sections of 30 lines, the caret at the end of Section 2's tenth line, well inside the view, and the find bar with its replace row. */
async function open(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSections(page, {
    count: 3,
    scroll: true,
    blocks: (i) => Array.from({ length: 30 }, (_, n) => ({ type: "paragraph", content: [{ type: "text", text: `S${i + 1} line ${n + 1}.` }] })),
  });
  await page.locator('.section-slot[data-entry$="000000000002"]').evaluate((el) => el.scrollIntoView());
  await editorOf(page, 2).locator("p").nth(9).click();
  await editorCaughtUp(editorOf(page, 2));
  await page.keyboard.press("Meta+ArrowRight"); // not End: on a Mac that glides to the bottom and leaves the caret
  await editorCaughtUp(editorOf(page, 2));
  await page.keyboard.press("ControlOrMeta+Alt+f");
  await expect(box(page, "Replace with")).toBeVisible();
  await settleView(page);
}

/** Tab leaves the bar for Section 2: the next letter is there, the bar is still open and the view has not moved. */
async function leavesForSectionTwo(page: Page, key: string) {
  await settleView(page);
  const top = await scrollTop(page);
  await page.keyboard.press(key);
  await expect(editorOf(page, 2)).toBeFocused();
  await page.keyboard.type("q");
  await expect(editorOf(page, 2)).toContainText("q");
  await expect(editorOf(page, 1)).not.toContainText("q");
  await expect(box(page, "Find")).toBeVisible();
  await expect(page.locator(".breadcrumb-title")).toHaveText("Section 2");
  expect(Math.abs((await scrollTop(page)) - top)).toBeLessThan(2);
}

for (const key of TABS) {
  test(`${key} from "Replace with" with nothing found goes back to the section searched`, async ({ page }) => {
    await open(page);
    for (const query of ["", "absent"]) {
      await box(page, "Find").fill(query);
      await box(page, "Replace with").click();
      await page.keyboard.type("new");
      await leavesForSectionTwo(page, key);
    }
    await expect(editorOf(page, 2).locator("p").nth(9)).toHaveText("S2 line 10.qq");
  });

  test(`${key} from "Replace with" after Replace all goes back to the section searched`, async ({ page }) => {
    await open(page);
    await box(page, "Find").fill("line 10.");
    await box(page, "Replace with").fill("row ten.");
    await page.getByRole("button", { name: "Replace all", exact: true }).click();
    await expect(editorOf(page, 2)).toContainText("S2 row ten.");
    await box(page, "Replace with").click();
    await leavesForSectionTwo(page, key);
  });

  for (const name of ["Replace one", "Replace all"]) {
    test(`${key} after ${name} by key leaves nothing to find goes back to the section searched`, async ({ page }) => {
      await open(page);
      await box(page, "Find").fill("line 10.");
      await box(page, "Replace with").fill("row ten.");
      const button = page.getByRole("button", { name, exact: true });
      await button.focus();
      await page.keyboard.press("Enter");
      await expect(editorOf(page, 2)).toContainText("S2 row ten.");
      // Greyed under the keyboard, which is then nowhere: the browser's next Tab goes on from the button.
      await expect(button).toBeDisabled();
      await expect.poll(() => inBar(page)).toBe(false);
      await leavesForSectionTwo(page, key);
    });
  }

  test(`${key} after a click on a greyed Replace button goes back to the section searched`, async ({ page }) => {
    await open(page);
    await box(page, "Find").fill("absent");
    const button = page.getByRole("button", { name: "Replace all", exact: true });
    await expect(button).toBeDisabled();
    await button.click({ force: true });
    await leavesForSectionTwo(page, key);
  });

  test(`${key} walks the bar with matches and then goes back to the section searched`, async ({ page }) => {
    await open(page);
    await box(page, "Find").fill("line 10.");
    await box(page, "Replace with").fill("row");
    await box(page, "Find").click();
    const all = key === "Tab" && webkit
      ? ["Find", "Replace with"]
      : ["Find", "Match case", "Whole word", "Find previous", "Find next", "Replace", "Close find", "Replace with", "Replace one", "Replace all"];
    for (const name of all) {
      await expect(page.locator(".find-bar :focus")).toHaveAttribute("aria-label", name);
      if (name !== all.at(-1)) await page.keyboard.press(key);
    }
    await leavesForSectionTwo(page, key);
  });

  test(`Shift+${key} goes back through the bar and out of its top, into no section`, async ({ page }) => {
    await open(page);
    await box(page, "Find").fill("line 10.");
    await box(page, "Replace with").click();
    await page.keyboard.press(`Shift+${key}`);
    await expect(key === "Tab" && webkit ? box(page, "Find") : page.getByRole("button", { name: "Close find", exact: true })).toBeFocused();
    await box(page, "Find").click();
    await page.keyboard.press(`Shift+${key}`);
    expect(await inBar(page)).toBe(false);
    expect(await page.evaluate(() => !!document.activeElement?.closest(".section-scroll"))).toBe(false);
    await expect(box(page, "Find")).toBeVisible();
  });
}

test("the way back up from the writing goes into the bar, not round in a circle", async ({ page }) => {
  await seedSections(page, { count: 1, scroll: false });
  const writing = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await writing.click();
  await page.keyboard.press("ControlOrMeta+Alt+f");
  await box(page, "Replace with").click();
  await page.keyboard.press("Tab");
  await expect(writing).toBeFocused();
  // Option, for the writing keeps Shift+Tab for its indent.
  await page.keyboard.press("Shift+Alt+Tab");
  await expect(box(page, "Replace with")).toBeFocused();
});
