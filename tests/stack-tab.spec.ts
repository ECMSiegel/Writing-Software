import { expect, test, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { showComments } from "./helpers/commentView";
import { runFromPalette, setRulerBox, setupPanel } from "./helpers/documentSetup";
import { putComments } from "./helpers/longComments";
import { besidePdf, seedSections, setLayout, settleView, type Layout } from "./helpers/sectionScroll";

// TABSTACK: with Scroll through sections on, Tab into the sections from anywhere went to the first of them (Shift+Tab
// from below: the last), not the one the writer was in; the view jumped there and the next letter was typed there.

// WebKit's plain Tab passes over buttons, Option+Tab stops at them (tests/find-tab.spec.ts).
const webkit = process.env.PW_BROWSER === "webkit";
const TABS = webkit ? ["Tab", "Alt+Tab"] : ["Tab"];
const ALL = webkit ? "Alt+Tab" : "Tab";

const editorOf = (page: Page, n: number) => page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true });
const scrollTop = (page: Page) => page.locator(".writer-scroll").evaluate((el) => el.scrollTop);
const inSections = (page: Page) => page.evaluate(() => !!document.activeElement?.closest(".section-scroll"));

/** The caret at the end of the tenth line of section `n`, well inside the view. */
async function caretIn(page: Page, n: number) {
  await page.locator(`.section-slot[data-entry$="00000000000${n}"]`).evaluate((el) => el.scrollIntoView());
  await editorOf(page, n).locator("p").nth(9).click();
  await editorCaughtUp(editorOf(page, n));
  await page.keyboard.press("Meta+ArrowRight"); // not End: on a Mac that scrolls to the bottom and leaves the caret
  await editorCaughtUp(editorOf(page, n));
  await settleView(page);
}

/** `count` sections of 30 lines. */
async function open(page: Page, count = 3) {
  await page.setViewportSize({ width: 1440, height: 900 });
  return seedSections(page, {
    count,
    scroll: true,
    blocks: (i) => Array.from({ length: 30 }, (_, n) => ({ type: "paragraph", content: [{ type: "text", text: `S${i + 1} line ${n + 1}.` }] })),
  });
}

async function toToolbar(page: Page) {
  await page.keyboard.press("ControlOrMeta+Alt+t");
  await expect(page.locator(".format-bar :focus")).toHaveCount(1);
}

/** The keyboard is in the writing of section `n`, and the next letter goes to its caret. */
async function writesIn(page: Page, n: number) {
  await expect(editorOf(page, n)).toBeFocused();
  await editorCaughtUp(editorOf(page, n));
  await page.keyboard.type("q");
  await expect(editorOf(page, n).locator("p").nth(9)).toHaveText(`S${n} line 10.q`);
}

/** `key` until the keyboard is among the sections: it is in section `n`, and the view has not moved. */
async function landsIn(page: Page, n: number, key: string) {
  await settleView(page);
  expect(await inSections(page)).toBe(false);
  const top = await scrollTop(page);
  await expect(async () => {
    await page.keyboard.press(key);
    expect(await inSections(page)).toBe(true);
  }).toPass({ intervals: [0], timeout: 20_000 });
  await writesIn(page, n);
  await expect(page.locator(".breadcrumb-title")).toHaveText(`Section ${n}`);
  expect(Math.abs((await scrollTop(page)) - top)).toBeLessThan(2);
}

for (const key of TABS) {
  test(`${key} from the formatting bar goes to the section with the caret`, async ({ page }) => {
    await open(page);
    await caretIn(page, 2);
    await toToolbar(page);
    await landsIn(page, 2, key);
  });
}

for (const layout of ["pages", "continuous"] as Layout[]) {
  test(`${ALL} past the rulers goes to the section with the caret (${layout})`, async ({ page }) => {
    await open(page);
    await setLayout(page, layout);
    await setRulerBox(page, "rulerTop", true);
    await setRulerBox(page, "rulerSide", true);
    await caretIn(page, 2);
    await toToolbar(page);
    await landsIn(page, 2, ALL);
  });
}

test("the section goes with a click: the next Tab from the bar goes to the section clicked", async ({ page }) => {
  await open(page);
  await caretIn(page, 2);
  await caretIn(page, 3);
  await toToolbar(page);
  await landsIn(page, 3, ALL);
});

test(`Shift+${ALL} from the comments goes to the section with the caret`, async ({ page }) => {
  const ids = await open(page);
  await putComments(page, [{ entryId: ids[1], quote: "line 12", text: "A comment" }]);
  await showComments(page);
  await caretIn(page, 2);
  await page.locator(".comment-rail").getByRole("button", { name: "Go to A comment" }).focus();
  await landsIn(page, 2, `Shift+${ALL}`);
});

test(`Shift+${ALL} from the History panel goes to the section with the caret`, async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await caretIn(page, 2);
  await page.locator(".versions").getByRole("button", { name: "Take snapshot", exact: true }).focus();
  await landsIn(page, 2, `Shift+${ALL}`);
});

test(`Shift+${ALL} from a PDF beside goes to the section with the caret`, async ({ page }) => {
  await open(page);
  await besidePdf(page);
  await caretIn(page, 2);
  await page.getByRole("region", { name: "PDF: source.pdf" }).focus();
  await landsIn(page, 2, `Shift+${ALL}`);
});

test("from one section's writing Tab still goes on to the next, back to the one before, and out at both ends", async ({ page }) => {
  // Option, for the writing keeps plain Tab for its indent.
  await open(page);
  await caretIn(page, 2);
  await page.keyboard.press("Alt+Tab");
  await expect(editorOf(page, 3)).toBeFocused();
  await page.keyboard.press("Shift+Alt+Tab");
  await expect(editorOf(page, 2)).toBeFocused();
  await page.keyboard.press("Shift+Alt+Tab");
  await expect(editorOf(page, 1)).toBeFocused();
  await page.keyboard.press("Shift+Alt+Tab");
  await expect(page.locator(".format-bar :focus")).toHaveCount(1);
  await caretIn(page, 3);
  await page.keyboard.press("Alt+Tab");
  expect(await inSections(page)).toBe(false);
});

test("the sidebar, the tab strip and the top of the window: Tab goes to the section with the caret", async ({ page }) => {
  await open(page);
  await caretIn(page, 2);
  for (const from of [page.locator(".sidebar .entry-main").first(), page.getByRole("navigation", { name: "Open projects" }).getByRole("button", { name: "Scroll trial", exact: true })]) {
    await from.focus();
    await landsIn(page, 2, ALL);
    await page.keyboard.press("Backspace");
  }
  // Backwards from the window's first stop comes in from below.
  await page.keyboard.press("ControlOrMeta+Alt+t");
  await landsIn(page, 2, `Shift+${ALL}`);
});

for (const side of ["header", "footer"]) {
  for (const key of [ALL, `Shift+${ALL}`]) {
    test(`${key} from the page ${side} goes to the writing of its section`, async ({ page }) => {
      await open(page);
      await setLayout(page, "pages");
      await caretIn(page, 2);
      await runFromPalette(page, `Edit page ${side}`);
      await expect(page.getByRole("textbox", { name: `Page ${side}`, exact: true })).toBeFocused();
      await page.keyboard.press(key);
      await writesIn(page, 2);
    });
  }
}

for (const key of [ALL, `Shift+${ALL}`]) {
  test(`${key} from another section's page header, opened by a double-click, stays in that section`, async ({ page }) => {
    await open(page, 8);
    await setLayout(page, "pages");
    await caretIn(page, 1);
    const seventh = page.locator('.section-slot[data-entry$="000000000007"]');
    await seventh.evaluate((el) => el.scrollIntoView());
    await settleView(page);
    await seventh.locator('.page-edge[data-page="0"][data-side="header"]').dblclick({ force: true }); // the band takes no pointer
    await expect(seventh.getByRole("textbox", { name: "Page header", exact: true })).toBeFocused();
    await expect(setupPanel(page)).toBeVisible();
    await settleView(page);
    const top = await scrollTop(page);
    await page.keyboard.press(key);
    await expect(editorOf(page, 7)).toBeFocused();
    await editorCaughtUp(editorOf(page, 7));
    await page.keyboard.type("q");
    await expect(editorOf(page, 7)).toContainText("q");
    await expect(page.locator(".breadcrumb-title")).toHaveText("Section 7");
    await settleView(page);
    expect(Math.abs((await scrollTop(page)) - top)).toBeLessThan(2);
  });
}
