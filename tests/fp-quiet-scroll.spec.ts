import { test, expect, type Locator, type Page } from "@playwright/test";
import { create, keepAsFragment } from "./pages-helpers";
import { enterSource, openResearch } from "./helpers/research";
import { showTuckedSidebar } from "./helpers/settings";
import { showAids } from "./helpers/toolbarMenus";

// FP23: panels and menus hide the Mac scroll bar; inner scrollers fade their cut edges, framed
// surfaces (dialogs, popovers, menus) do not. The writing page, a version, Bibliography and the
// Projects list hide it too, without a fade (owner, 30 Dec 2026).
test.use({ viewport: { width: 1100, height: 600 } });

const state = (loc: Locator) =>
  loc.evaluate((el) => ({
    bar: getComputedStyle(el).scrollbarWidth,
    top: el.hasAttribute("data-scroll-top"),
    bottom: el.hasAttribute("data-scroll-bottom"),
    scrollTop: el.scrollTop,
    overflows: el.scrollHeight > el.clientHeight + 2,
    mask: getComputedStyle(el).maskImage || getComputedStyle(el).webkitMaskImage || "none",
  }));

/** Both fade marks from one read. The app sets them on the animation frame after a scroll or a change
 *  of content (scrollFade.ts), so they are polled, never read once (CI-3a). */
const marks = async (loc: Locator) => {
  const { top, bottom } = await state(loc);
  return { top, bottom };
};

/** The bar is hidden, the fade marks follow the scroll position, and the wheel still scrolls. */
async function expectQuiet(page: Page, loc: Locator, label: string) {
  const first = await state(loc);
  expect(first.overflows, `${label} has more content than fits`).toBe(true);
  expect(first.bar, `${label} scrollbar-width`).toBe("none");
  await expect.poll(() => marks(loc), `${label} data-scroll-top / data-scroll-bottom at the top`).toEqual({ top: false, bottom: true });
  await loc.hover();
  await page.mouse.wheel(0, 6000);
  await expect.poll(async () => (await state(loc)).scrollTop, `${label} wheel scrolls`).toBeGreaterThan(0);
  // A long surface may need more than one wheel turn: go to the very end for the end marks.
  await loc.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await expect.poll(() => marks(loc), `${label} data-scroll-top / data-scroll-bottom at the end`).toEqual({ top: true, bottom: false });
}

/** A framed surface (dialog, popover, menu): the bar is hidden and there is no fade at all, because
 *  the mask would fade the frame's own border, background and shadow (Final polish ruling, FP23). */
async function expectHiddenNoFade(page: Page, loc: Locator, label: string) {
  const first = await state(loc);
  expect(first.overflows, `${label} has more content than fits`).toBe(true);
  expect(first.bar, `${label} scrollbar-width`).toBe("none");
  expect(first.top || first.bottom, `${label} has no data-scroll-* mark`).toBe(false);
  expect(first.mask, `${label} has no mask`).toBe("none");
  await loc.hover();
  await page.mouse.wheel(0, 6000);
  await expect.poll(async () => (await state(loc)).scrollTop, `${label} wheel scrolls`).toBeGreaterThan(0);
  const end = await state(loc);
  expect(end.top || end.bottom, `${label} has no data-scroll-* mark at the end`).toBe(false);
}

/** Back to the top, focus the surface itself (no control's own arrow-key handling in the way), and
 *  ArrowDown still scrolls it. Held, as a finger holds it: headless WebKit scrolls only while the key is down. */
async function expectKeysScroll(page: Page, loc: Locator, label: string) {
  await loc.evaluate((el) => {
    el.scrollTop = 0;
    if (!el.hasAttribute("tabindex")) el.tabIndex = -1;
    el.focus({ preventScroll: true });
  });
  await page.keyboard.press("ArrowDown", { delay: 200 });
  await page.keyboard.press("ArrowDown", { delay: 200 });
  await expect.poll(async () => (await state(loc)).scrollTop, `${label} arrow keys scroll`).toBeGreaterThan(0);
}

/** Shortcuts groups start closed (FP33): open every one, then go back to the top, so the tab
 *  overflows as it did when every row was shown. */
async function openAllGroups(dialog: Locator) {
  const closed = dialog.getByRole("region", { name: "Shortcuts" }).locator('.shortcut-group h3 button[aria-expanded="false"]');
  while ((await closed.count()) > 0) await closed.first().click();
  await dialog.getByRole("tabpanel").evaluate((el) => { el.scrollTop = 0; });
}

async function rightClickFirstSection(page: Page) {
  // From the keyboard: in a short window the row can sit under the bottom rows, out of the pointer's
  // reach. Just after a project opens the editor can take focus back, so retry until the menu stays.
  await expect(async () => {
    await page.locator('[data-group="manuscript"] .entry-main').first().focus();
    await page.keyboard.press("Shift+F10");
    await expect(page.getByRole("menu")).toBeVisible({ timeout: 1_000 });
    // A late window resize or sidebar scroll (both close the menu, by design) must not follow.
    await page.waitForTimeout(400);
    await expect(page.getByRole("menu")).toBeVisible({ timeout: 100 });
  }).toPass({ timeout: 15_000 });
}

const words = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`).join(" ");

test("the Settings dialog keeps its frame still and its tab panel hides its bar and fades", async ({ page }) => {
  await page.goto("/");
  await page.locator(".library-display > .library-settings").click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  await openAllGroups(dialog);
  // FP30: the frame does not scroll (it keeps its X in view); the chosen tab's panel inside it does,
  // with the bar hidden and its cut edge faded.
  expect((await state(dialog)).overflows, "the Settings frame itself does not scroll").toBe(false);
  const panel = dialog.getByRole("tabpanel");
  await panel.evaluate((el) => { el.scrollTop = 0; });
  await expectQuiet(page, panel, "Settings tab panel");
});

test("a long right-click menu hides its bar with no fade", async ({ page }) => {
  await create(page, "Quiet menu");
  await page.setViewportSize({ width: 1100, height: 220 });
  await rightClickFirstSection(page);
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await expectHiddenNoFade(page, menu, "context menu");
});

test("the More formatting popover hides its bar with no fade", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 420 });
  await create(page, "Quiet more");
  await page.getByRole("button", { name: "More formatting", exact: true }).click();
  await expectHiddenNoFade(page, page.locator(".toolbar-popover.is-more"), "More popover");
});

test("the fragment panel hides its bar and fades", async ({ page }) => {
  await create(page, "Quiet fragments");
  await keepAsFragment(page, words("alpha", 500));
  await page.locator(".group-title").filter({ hasText: /^Fragments$/ }).click();
  const aside = page.locator(".fragment-aside");
  await expect(aside).toBeVisible();
  // Fragments start closed (FP39): open this one so its 500 words overflow the panel.
  await aside.locator('button[aria-expanded="false"]').first().click();
  await expectQuiet(page, aside, "fragment panel");
  await expectKeysScroll(page, aside, "fragment panel");
});

test("the Prose issues list hides its bar and fades", async ({ page }) => {
  await create(page, "Quiet prose");
  await page.getByRole("textbox", { name: "Writing editor" }).fill("The the cat sat. ".repeat(40));
  await showAids(page);
  await page.getByRole("button", { name: "Prose check", exact: true }).click();
  await page.getByRole("checkbox", { name: "On", exact: true }).check();
  const list = page.locator(".prose-issues");
  await expect(list.locator(".prose-issue-row").nth(20)).toBeAttached();
  await expectQuiet(page, list, "Prose issues");
  await expectKeysScroll(page, list, "Prose issues");
});

test("History: the Versions panel hides the bar with no fade; the version pages hide theirs too", async ({ page }) => {
  await create(page, "Quiet history");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill(Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1} of the long snapshot.`).join("\n"));
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill("Long one");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  const versions = page.locator(".versions");
  await expect(versions).toBeVisible();
  const aside = await state(versions);
  expect(aside.bar, "Versions panel scrollbar-width").toBe("none");
  expect(aside.top || aside.bottom || aside.mask !== "none", "Versions panel has no fade").toBe(false);
  await versions.getByRole("button", { name: /Long one/ }).click();
  // A version opens as pages in the main area (FP3C): a document surface like Read.
  const pages = page.locator(".version-pages");
  await expect(pages).toBeVisible();
  const shown = await state(pages);
  expect(shown.overflows, "version pages scroll").toBe(true);
  expect(shown.bar, "version pages").toBe("none");
});

test("Find in project results hide their bar and fade", async ({ page }) => {
  await create(page, "Quiet find");
  await page.setViewportSize({ width: 1100, height: 420 });
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("The cat sat.");
  for (let i = 1; i <= 8; i++) {
    await page.getByRole("button", { name: "New section", exact: true }).click();
    await page.getByLabel("Title", { exact: true }).fill(`Cat part ${i}`);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await editor.fill(`A cat again, ${i}.`);
  }
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
  await page.getByRole("textbox", { name: "Search project" }).fill("cat");
  const hits = page.locator(".find-hits");
  await expect(hits.locator(".find-hit", { hasText: "Cat part 8" })).toBeVisible();
  await expectQuiet(page, hits, "Find hits");
  await expectKeysScroll(page, hits, "Find hits");
});

test("the command palette list hides its bar and fades", async ({ page }) => {
  await create(page, "Quiet palette");
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("Meta+Shift+p");
  await expectQuiet(page, page.locator(".command-palette-list"), "command palette list");
});

test("the project Settings panel, the sidebar and the Research panel hide their bars", async ({ page }) => {
  await create(page, "Quiet panels");
  await expect(page.locator(".sidebar-groups")).toBeVisible();
  expect((await state(page.locator(".sidebar-groups"))).bar).toBe("none");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-aside")).toBeVisible();
  expect((await state(page.locator(".research-body"))).bar, "research body").toBe("none");
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  await expectQuiet(page, page.locator(".settings-page .tabs-set > .tabs-panel"), "project Settings panel");
});

// A Mac with a mouse plugged in draws bars that stay and take room; Playwright hides Chromium's unless told not to.
test("where bars take room the writing, Bibliography and the Projects list show none, and still scroll", async ({ playwright, browserName, baseURL }) => {
  const browser = await playwright[browserName].launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
  const page = await browser.newPage({ baseURL, viewport: { width: 1100, height: 600 } });
  const expectNoBar = async (selector: string) => {
    const scroller = page.locator(selector).first();
    await expect(scroller).toBeVisible();
    expect(await scroller.evaluate((el: HTMLElement) => {
      const style = getComputedStyle(el);
      return el.offsetWidth - el.clientWidth - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth);
    }), selector).toBe(0);
    expect((await state(scroller)).bar, selector).toBe("none");
  };
  await create(page, "No bars");
  await page.getByRole("textbox", { name: "Writing editor" }).fill(words("line", 90));
  await expectNoBar(".writer-scroll");
  await page.locator(".writer-scroll").first().hover();
  await page.mouse.wheel(0, 600);
  await expect.poll(async () => (await state(page.locator(".writer-scroll").first())).scrollTop).toBeGreaterThan(0);
  await showTuckedSidebar(page);
  await openResearch(page);
  await enterSource(page, "Coastal Methods");
  await showTuckedSidebar(page);
  await page.locator(".sidebar").getByRole("button", { name: "Bibliography", exact: true }).click();
  await expectNoBar(".bibliography-page");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await expectNoBar(".library");
  await browser.close();
});
