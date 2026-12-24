import { test, expect, type Page } from "@playwright/test";
import { setPageView } from "./pages-helpers";
import { showTuckedSidebar } from "./helpers/settings";
import { textPdf } from "../src/research/pdf/testPdfs";

// RS-1: the Research panel's title, tabs and close button stay put; only the body below them scrolls,
// and the rail beside the body keeps its place and height while the body scrolls.
test.use({ viewport: { width: 1240, height: 840 } });

const SCROLLER = ".research-body";

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await setPageView(page, false);
}

async function openResearch(page: Page) {
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
}

/** Adds `count` sources the way a user would: through the CSL JSON import (as tests/fp-research-rail.spec.ts). */
async function addSources(page: Page, count: number, rowsAfter = count) {
  const items = Array.from({ length: count }, (_, i) => ({
    id: `s${i}`,
    type: "book",
    title: `Source number ${i + 1}`,
    author: [{ family: `Author${i + 1}`, given: "A." }],
    publisher: "Press",
    "publisher-place": "Place",
    issued: { "date-parts": [[2000 + (i % 20)]] },
  }));
  await page.getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({
    name: "many.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(items)),
  });
  await page.getByRole("button", { name: "Add sources" }).click();
  await expect(page.locator("[data-research-row]")).toHaveCount(rowsAfter);
}

const scrollTo = (page: Page, top: number | "end") =>
  page.locator(SCROLLER).evaluate((el, to) => { el.scrollTop = to === "end" ? el.scrollHeight : to; }, top);

/** The top of the panel's title, each tab and the close button, and whether each is inside the window. */
const headTops = (page: Page) =>
  page.evaluate(() => {
    const els = [
      document.querySelector(".research-aside .panel-title"),
      ...document.querySelectorAll(".research-tabs button"),
      document.querySelector('.research-aside [aria-label="Close research"]'),
    ].filter((el): el is Element => !!el);
    const aside = document.querySelector(".research-aside")!.getBoundingClientRect();
    return els.map((el) => {
      const box = el.getBoundingClientRect();
      return { top: box.top, inView: box.top >= aside.top - 0.5 && box.bottom <= aside.bottom + 0.5 && box.bottom <= innerHeight };
    });
  });

const railBox = (page: Page) =>
  page.locator(".research-rail-box").evaluate((el) => {
    const box = el.getBoundingClientRect();
    return { top: box.top, height: box.height };
  });

test("the title, tabs and close button stay fixed while the Research body scrolls to the end", async ({ page }, testInfo) => {
  await page.goto("/");
  await create(page, "Fixed head");
  await openResearch(page);
  await addSources(page, 30);
  const before = await headTops(page);
  // Sources, Notes and From this folder (PDFs shows only once a PDF is attached): one title, the tabs, one close.
  expect(before.length).toBeGreaterThanOrEqual(5);
  expect(before.every((el) => el.inView)).toBe(true);
  await scrollTo(page, "end");
  await expect.poll(() => page.locator(SCROLLER).evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
  const after = await headTops(page);
  expect(after.length).toBe(before.length);
  after.forEach((el, i) => {
    expect(Math.abs(el.top - before[i].top), `head control ${i} moved`).toBeLessThanOrEqual(1);
    expect(el.inView, `head control ${i} left the view`).toBe(true);
  });
  await page.screenshot({ path: testInfo.outputPath("sources-end.png") });
});

test("the rail box keeps its top and height while the body scrolls 29 px", async ({ page }) => {
  await page.goto("/");
  await create(page, "Rail still");
  await openResearch(page);
  await addSources(page, 30);
  await expect(page.locator(".research-rail-box")).toHaveCount(1);
  await scrollTo(page, 0);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const at0 = await railBox(page);
  await scrollTo(page, 29);
  await expect.poll(() => page.locator(SCROLLER).evaluate((el) => el.scrollTop)).toBe(29);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const at29 = await railBox(page);
  expect(Math.abs(at29.top - at0.top), "rail box top").toBeLessThanOrEqual(1);
  expect(Math.abs(at29.height - at0.height), "rail box height").toBeLessThanOrEqual(1);
});

test("the tab rule is as wide on Sources (with a rail) as on Notes", async ({ page }) => {
  await page.goto("/");
  await create(page, "Tab rule");
  await openResearch(page);
  await addSources(page, 30);
  await expect(page.locator(".research-rail-box")).toHaveCount(1);
  const tabs = page.locator(".research-tabs");
  const onSources = await tabs.evaluate((el) => el.getBoundingClientRect().width);
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  await expect(page.getByRole("button", { name: "Notes", exact: true })).toHaveAttribute("aria-pressed", "true");
  const onNotes = await tabs.evaluate((el) => el.getBoundingClientRect().width);
  expect(Math.abs(onSources - onNotes)).toBeLessThanOrEqual(0.5);
});

// WS-18 (0.7.0) changed this case: reopened by the Research heading in the same session, the panel's body comes back
// where it was, whether it stayed mounted or was drawn again (before WS-18 a redrawn body started at 0).
test("closing and reopening the panel shows the title; the body's scroll comes back where it was", async ({ page }, testInfo) => {
  await page.goto("/");
  await create(page, "Reopen");
  await openResearch(page);
  await addSources(page, 30);
  await scrollTo(page, 200);
  await expect.poll(() => page.locator(SCROLLER).evaluate((el) => el.scrollTop)).toBe(200);
  await page.locator(SCROLLER).evaluate((el) => { (el as HTMLElement & { rsMark?: boolean }).rsMark = true; });
  await page.getByRole("button", { name: "Close research" }).click();
  await expect(page.locator(".research-panel")).toHaveCount(0);
  await openResearch(page);
  await expect.poll(() => page.locator(SCROLLER).evaluate((el) => el.scrollTop)).toBe(200);
  const { kept, top } = await page.locator(SCROLLER).evaluate((el) => ({
    kept: !!(el as HTMLElement & { rsMark?: boolean }).rsMark,
    top: el.scrollTop,
  }));
  const reopen = kept ? `stayed mounted, scrollTop ${top}` : `remounted, scrollTop ${top}`;
  testInfo.annotations.push({ type: "reopen", description: reopen });
  console.log(`RS-1 reopen: ${reopen}`);
  expect(top).toBe(200);
  const title = page.locator(".research-aside .panel-title");
  await expect(title).toBeInViewport();
  const head = await headTops(page);
  expect(head.every((el) => el.inView)).toBe(true);
});

// L1: a blank new source is dropped by the close. Its going must not take the place with it.
test("reopening after closing on a blank new source still comes back to the place", async ({ page }) => {
  await page.goto("/");
  await create(page, "Reopen on a draft");
  await openResearch(page);
  await addSources(page, 30);
  await page.getByRole("button", { name: "Enter manually" }).click();
  await expect(page.getByLabel("Title", { exact: true })).toBeVisible();
  await scrollTo(page, 200);
  await page.getByRole("button", { name: "Close research" }).click();
  await expect(page.locator(".research-panel")).toHaveCount(0);
  await openResearch(page);
  await expect(page.locator(".source-item")).toHaveCount(30);
  await expect.poll(() => page.locator(SCROLLER).evaluate((el) => el.scrollTop)).toBe(200);
});

// SHOTS (Decision 8): the Fragment library, Sources scrolled to the end (and at the top with a source focused by
// keyboard), Notes and PDFs, at 2560 x 1415 first, then 1240 x 840, 862 x 682 and 850 x 600, light and dark.
// It also logs whether a focus ring at the body's left edge has room, and checks no direct child of the
// scrolling body is squeezed (shorter than its content).
async function clickGroup(page: Page, name: string) {
  const title = page.locator(".group-title").filter({ hasText: new RegExp(`^${name}$`) });
  await showTuckedSidebar(page);
  await title.click();
}

const SIZES = [[2560, 1415], [1240, 840], [862, 682], [850, 600]] as const;
for (const scheme of ["light", "dark"] as const) {
  for (const [w, h] of SIZES) {
    const size = `${w}x${h}`;
    test(`pictures ${size} ${scheme}: Fragment library, Sources at the end, Notes and PDFs`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width: w, height: h });
      await page.goto("/");
      await create(page, `Shots ${scheme}`);
      // The Fragment library first: it keeps `.research-aside` without the fixed head (unchanged).
      await clickGroup(page, "Fragments");
      await expect(page.locator(".fragment-aside")).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`fragments-${size}-${scheme}.png`) });
      await clickGroup(page, "Research");
      await expect(page.locator(".research-panel")).toBeVisible();
      await page.getByRole("button", { name: "Enter manually" }).click();
      await page.getByLabel("Title", { exact: true }).fill("A source with a PDF");
      await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
      await page.getByLabel("Year", { exact: true }).fill("2026");
      const source = page.locator(".source-item").filter({ hasText: "A source with a PDF" });
      await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
        name: "shots.pdf", mimeType: "application/pdf", buffer: Buffer.from(await textPdf([["RS-1 pictures"]])),
      });
      await addSources(page, 30, 31);
      const tabs = page.getByRole("navigation", { name: "Research sections" });
      await scrollTo(page, 0);
      const toggle = page.locator("button.source-toggle.row").first();
      await toggle.focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      const probe = await page.evaluate(() => {
        const body = document.querySelector(".research-body")!;
        const b = body.getBoundingClientRect();
        const focused = document.activeElement!;
        const f = focused.getBoundingClientRect();
        const style = getComputedStyle(focused);
        const ring = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
        const squeezed = [...body.children].filter((c) => (c as HTMLElement).scrollHeight > (c as HTMLElement).offsetHeight + 1).map((c) => c.className);
        return { focused: focused.className, ringLeftRoom: f.left - ring - b.left, focusVisible: focused.matches(":focus-visible"), squeezed };
      });
      console.log(`RS-1 probe ${size} ${scheme}: ${JSON.stringify(probe)}`);
      expect(probe.squeezed, "a direct child of the body is shorter than its content").toEqual([]);
      await page.screenshot({ path: testInfo.outputPath(`sources-top-focus-${size}-${scheme}.png`) });
      await scrollTo(page, "end");
      await page.waitForTimeout(100);
      await page.screenshot({ path: testInfo.outputPath(`sources-end-${size}-${scheme}.png`) });
      await tabs.getByRole("button", { name: "Notes", exact: true }).click();
      await page.screenshot({ path: testInfo.outputPath(`notes-${size}-${scheme}.png`) });
      await tabs.getByRole("button", { name: "PDFs", exact: true }).click();
      await page.screenshot({ path: testInfo.outputPath(`pdfs-${size}-${scheme}.png`) });
    });
  }
}
