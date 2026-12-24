import { test, expect, type Page } from "@playwright/test";
import { create, dense, seedBlocks, setZoom, settle, togglePageView } from "./pages-helpers";
import { seedSections } from "./helpers/sectionScroll";
import { tabKey } from "./helpers/tab";

// UI wave 5, C3 (docs/agent-work/2026-11-01-ui-wave-5/PLAN.md): with
// "Floating sidebar and research" on and room in the left margin, the sidebar
// is bare text on the page's own background, one FLOAT_GAP (16 px) clear of
// the document column, below the format bar and above the footer. Without
// room (narrow window, big zoom, split view, destination pages) it is the
// normal panel. The setting is seeded in storage so these specs do not depend
// on the Settings checkbox (covered by appearance/projects-screen specs).

const GAP = 16;
const TRANSPARENT = "rgba(0, 0, 0, 0)";

type Box = { left: number; right: number; top: number; bottom: number };

function seedFloating(page: Page, floating: boolean) {
  return page.addInitScript((on) => {
    localStorage.setItem("personal-word.restoreTabs", "true");
    let saved: Record<string, unknown> = {};
    try {
      saved = JSON.parse(localStorage.getItem("folio.workspace.sidebar") ?? "{}") ?? {};
    } catch {
      saved = {};
    }
    localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ ...saved, floating: on }));
  }, floating);
}

async function setPaged(page: Page, paged: boolean) {
  if ((await page.locator(".is-paged").count() > 0) !== paged) await togglePageView(page);
  await expect(page.locator(".is-paged")).toHaveCount(paged ? 1 : 0);
  await settle(page);
}

const rect = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el): Box => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  });

const intersects = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const shell = (page: Page) => page.locator(".sidebar-shell");
const sidebar = (page: Page) => page.locator("aside.sidebar");

/** Bare text: no fill, border or shadow on the sidebar or its search and title rows. */
async function expectBare(page: Page) {
  const look = await sidebar(page).evaluate((el) => {
    const s = getComputedStyle(el);
    const bg = (sel: string) => {
      const n = el.querySelector(sel);
      return n ? getComputedStyle(n).backgroundColor : "rgba(0, 0, 0, 0)";
    };
    return {
      background: s.backgroundColor,
      border: s.borderRightWidth,
      shadow: s.boxShadow,
      search: bg(".search"),
      searchInput: bg(".search input"),
      title: bg(".sidebar-title-row"),
      actions: [...el.querySelectorAll(".group-actions")].map((n) => getComputedStyle(n).backgroundColor),
    };
  });
  expect(look.background).toBe(TRANSPARENT);
  expect(look.border).toBe("0px");
  expect(look.shadow).toBe("none");
  expect(look.search).toBe(TRANSPARENT);
  expect(look.searchInput).toBe(TRANSPARENT);
  expect(look.title).toBe(TRANSPARENT);
  for (const a of look.actions) expect(a).toBe(TRANSPARENT);
}

/** The sidebar sits in the margin: clear of the column by the gap, never on the bars. */
async function expectClear(page: Page, column: string) {
  await settle(page);
  const side = await rect(page, "aside.sidebar");
  const doc = await rect(page, column);
  expect(side.right + GAP, `sidebar right ${side.right} vs ${column} left ${doc.left}`).toBeLessThanOrEqual(doc.left + 0.5);
  expect(intersects(side, await rect(page, ".format-bar"))).toBe(false);
  expect(intersects(side, await rect(page, ".topbar"))).toBe(false);
  // Wave 7 C: the box starts at the window edge, like the docked sidebar; its padding keeps the
  // contents in from the edge (the aligned-contents test checks their position).
  expect(side.left).toBeLessThanOrEqual(0.5);
}

test.describe("floating sidebar", () => {
  test.use({ viewport: { width: 1600, height: 900 } });

  test("off by default: the normal panel", async ({ page }) => {
    await seedFloating(page, false);
    await create(page, "Floating off");
    await expect(shell(page)).not.toHaveClass(/is-floating/);
    await expect(sidebar(page)).not.toHaveCSS("background-color", TRANSPARENT);
  });

  test("page view at 100 %: bare text in the left margin, clear of the sheet", async ({ page }) => {
    await seedFloating(page, true);
    await create(page, "Floating pages");
    await setPaged(page, true);
    await expect(shell(page)).toHaveClass(/is-floating/);
    await expectBare(page);
    await expectClear(page, ".editor-paper");
    // The sidebar text sits on the desk.
    const desk = await page.locator(".is-paged").evaluate((el) => getComputedStyle(el).backgroundColor);
    const surface = await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.background = "var(--surface)";
      document.body.append(probe);
      const c = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return c;
    });
    expect(desk).toBe(surface);
    // The workspace spans the window: the shell takes no flex space.
    expect((await rect(page, ".workspace")).left).toBeLessThanOrEqual(0.5);
    // FP38: the bottom rows sit at the bottom of the window, where the docked ones do.
    expect((await rect(page, "aside.sidebar")).bottom).toBeCloseTo(page.viewportSize()!.height, 0);
  });

  test("UI wave 7 C: at one window size the floating contents line up with the docked ones", async ({ page }) => {
    // The left edges (window px) of the search icon, first group icon, first entry icon
    // and first bottom-row element. Same window, same page view; only floating differs.
    const lefts = () =>
      page.evaluate(() => {
        const left = (sel: string) => {
          const el = document.querySelector(sel);
          if (!el) throw new Error("missing " + sel);
          return el.getBoundingClientRect().left;
        };
        return {
          search: left(".search svg"),
          groupIcon: left(".sidebar-groups .group-title svg"),
          entryIcon: left(".sidebar-groups .entry-main svg"),
          bottomRow: left(".sidebar-bottom-groups .group-title"),
        };
      });
    // Init scripts run on every load, so the floating switch is applied only once a session
    // flag is set (before the reload below); the first load is the normal docked panel.
    await page.addInitScript(() => {
      localStorage.setItem("personal-word.restoreTabs", "true");
      if (sessionStorage.getItem("ui7c-float") !== "1") return;
      let saved: Record<string, unknown> = {};
      try {
        saved = JSON.parse(localStorage.getItem("folio.workspace.sidebar") ?? "{}") ?? {};
      } catch {
        saved = {};
      }
      localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ ...saved, floating: true }));
    });
    await page.setViewportSize({ width: 1600, height: 900 });
    await create(page, "Floating align");
    await setPaged(page, true);
    await expect(shell(page)).not.toHaveClass(/is-floating/);
    const docked = await lefts();
    await page.evaluate(() => sessionStorage.setItem("ui7c-float", "1"));
    await page.reload();
    // The fit re-measures on a page-view change, not on reload: flip the view off and back on.
    await setPaged(page, false);
    await setPaged(page, true);
    await expect(shell(page)).toHaveClass(/is-floating/);
    const floating = await lefts();
    for (const key of Object.keys(docked) as (keyof typeof docked)[]) {
      expect(Math.abs(floating[key] - docked[key]), `${key}: docked ${docked[key]} floating ${floating[key]}`).toBeLessThanOrEqual(1);
    }
  });

  test("a tight margin narrows the sidebar and still keeps the gap", async ({ page }) => {
    await seedFloating(page, true);
    await create(page, "Floating tight");
    await setPaged(page, true);
    await expect(shell(page)).toHaveClass(/is-floating/);
    const sheet = await rect(page, ".editor-paper");
    // A margin of 236 px leaves 204 px of room: narrower than the 270 px
    // sidebar, wider than the 190 px minimum.
    await page.setViewportSize({ width: Math.round(sheet.right - sheet.left) + 2 * 236, height: 900 });
    await settle(page);
    await expect(shell(page)).toHaveClass(/is-floating/);
    const side = await rect(page, "aside.sidebar");
    expect(side.right - side.left).toBeLessThan(270);
    expect(side.right - side.left).toBeGreaterThanOrEqual(190);
    await expectClear(page, ".editor-paper");
  });

  test("continuous view: clear of the text column", async ({ page }) => {
    await seedFloating(page, true);
    await create(page, "Floating continuous");
    await setPaged(page, false);
    await expect(shell(page)).toHaveClass(/is-floating/);
    await expectBare(page);
    await expectClear(page, ".writing-surface");
  });

  test("a narrow window falls back to the normal panel", async ({ page }) => {
    await seedFloating(page, true);
    // Wave 6 (T5): the fit counts the room floating would free, so the old 1100 px
    // window now floats in continuous view; 1040 px is below both views' fit.
    await page.setViewportSize({ width: 1040, height: 800 });
    await create(page, "Floating narrow");
    for (const paged of [true, false]) {
      await setPaged(page, paged);
      await expect(shell(page)).not.toHaveClass(/is-floating/);
      await expect(sidebar(page)).not.toHaveCSS("background-color", TRANSPARENT);
    }
  });

  test("a 1100 px window: continuous view floats and stays clear, page view keeps the panel", async ({ page }) => {
    await seedFloating(page, true);
    await page.setViewportSize({ width: 1100, height: 800 });
    await create(page, "Floating 1100");
    await setPaged(page, false);
    await expect(shell(page)).toHaveClass(/is-floating/);
    await expectBare(page);
    await expectClear(page, ".writing-surface");
    // The page sheet leaves a margin too small for the sidebar: the normal panel stays.
    await setPaged(page, true);
    await expect(shell(page)).not.toHaveClass(/is-floating/);
    await expect(sidebar(page)).not.toHaveCSS("background-color", TRANSPARENT);
  });

  test("page view at 150 % falls back, and floats again at 100 %", async ({ page }) => {
    await seedFloating(page, true);
    await create(page, "Floating zoom");
    await setPaged(page, true);
    await expect(shell(page)).toHaveClass(/is-floating/);
    await setZoom(page, 150);
    await settle(page);
    await expect(shell(page)).not.toHaveClass(/is-floating/);
    await setZoom(page, 100);
    await settle(page);
    await expect(shell(page)).toHaveClass(/is-floating/);
    await expectClear(page, ".editor-paper");
  });

  test("Toggle sidebar, pin, hover reveal and Escape keep working", async ({ page }) => {
    await seedFloating(page, true);
    await create(page, "Floating toggles");
    await setPaged(page, true);
    await expect(shell(page)).toHaveClass(/is-floating/);
    // Toggle sidebar unpins: still floating, hidden and inert until revealed.
    await page.getByRole("button", { name: "Toggle sidebar" }).click();
    await expect(shell(page)).toHaveClass(/is-floating/);
    await expect(shell(page)).not.toHaveClass(/is-revealed/);
    await expect(sidebar(page)).toHaveCSS("opacity", "0");
    expect(await sidebar(page).evaluate((el) => (el as HTMLElement).inert)).toBe(true);
    // The hover strip is at the window edge.
    const strip = page.getByRole("button", { name: "Show sidebar" });
    expect((await strip.boundingBox())!.x).toBeLessThanOrEqual(0.5);
    await page.mouse.move(800, 450);
    await page.mouse.move(3, 450);
    await expect(shell(page)).toHaveClass(/is-revealed/);
    await expect(sidebar(page)).toHaveCSS("opacity", "1");
    await expectBare(page);
    await expectClear(page, ".editor-paper");
    await page.mouse.move(800, 450);
    await expect(shell(page)).not.toHaveClass(/is-revealed/);
    // Keyboard: the strip reveals and focuses; Escape hides and returns to it.
    await strip.focus();
    await page.keyboard.press("Enter");
    await expect(shell(page)).toHaveClass(/is-revealed/);
    await expect(page.locator(".sidebar-pin")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(shell(page)).not.toHaveClass(/is-revealed/);
    await expect(strip).toBeFocused();
    // The strip reveals the unpinned sidebar (WS-15: the top bar's Toggle sidebar now pins it, as the key does);
    // the pin pins it again: floating and shown.
    await strip.focus();
    await page.keyboard.press("Enter");
    await expect(shell(page)).toHaveClass(/is-revealed/);
    await page.getByRole("button", { name: "Pin sidebar" }).click();
    await expect(shell(page)).toHaveClass(/is-pinned/);
    await expect(shell(page)).toHaveClass(/is-floating/);
    await expect(sidebar(page)).toHaveCSS("opacity", "1");
    // The width handle still works by keyboard and the setting survives the write.
    await page.getByRole("separator", { name: "Sidebar width" }).focus();
    await page.keyboard.press("ArrowLeft");
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("folio.workspace.sidebar") ?? "{}"));
    expect(saved.width).toBe(250);
    expect(saved.floating).toBe(true);
    await expectClear(page, ".editor-paper");
  });

  // Fable review finding 1: a real pointer crosses the 8-16 px gap between the
  // edge strip and the inset sidebar one pixel at a time; the sidebar must stay.
  test("unpinned: a slow 1 px pointer walk across the gap keeps the sidebar revealed", async ({ page }) => {
    await seedFloating(page, true);
    await create(page, "Floating slow walk");
    await setPaged(page, true);
    await page.getByRole("button", { name: "Toggle sidebar" }).click();
    await page.mouse.move(800, 450);
    await expect(shell(page)).not.toHaveClass(/is-revealed/);
    await page.mouse.move(0, 450);
    await page.mouse.move(3, 450);
    await expect(shell(page)).toHaveClass(/is-revealed/);
    for (let x = 4; x <= 24; x += 1) {
      await page.mouse.move(x, 450);
      await page.waitForTimeout(30);
      await expect(shell(page), `revealed at x=${x}`).toHaveClass(/is-revealed/);
    }
  });

  // Fable review finding 2: the unpinned shell is z-index 4 (under the 40 of
  // menus), so a format-bar menu paints over the revealed sidebar text.
  test("unpinned: z-index 4 and a format-bar menu paints above the sidebar", async ({ page }) => {
    // Narrow enough for the zoom menu to reach over the sidebar.
    await page.setViewportSize({ width: 1280, height: 720 });
    await seedFloating(page, true);
    await create(page, "Floating z-index");
    await setPaged(page, true);
    await page.getByRole("button", { name: "Toggle sidebar" }).click();
    await page.locator(".ProseMirror").first().click();
    await expect(shell(page)).not.toHaveClass(/is-revealed/);
    await expect(shell(page)).toHaveCSS("z-index", "4");
    await page.getByRole("button", { name: "Show sidebar" }).focus();
    await page.keyboard.press("Enter");
    await expect(shell(page)).toHaveClass(/is-revealed/);
    await expect(shell(page)).toHaveCSS("z-index", "4");
    const triggers = await page.locator(".format-bar button[aria-haspopup], .format-bar button[aria-expanded]").all();
    let checked = 0;
    for (const t of triggers) {
      if (!(await t.isVisible())) continue;
      await t.click();
      await page.waitForTimeout(300);
      const pop = page.locator(".popover:visible, .dropdown-menu:visible").last();
      if (!(await pop.count())) continue;
      const hit = await pop.evaluate((menu) => {
        const m = menu.getBoundingClientRect();
        const s = document.querySelector("aside.sidebar")!.getBoundingClientRect();
        const l = Math.max(m.left, s.left), r = Math.min(m.right, s.right);
        const tp = Math.max(m.top, s.top), b = Math.min(m.bottom, s.bottom);
        if (l >= r || tp >= b) return null;
        const top = document.elementFromPoint((l + r) / 2, (tp + b) / 2);
        return { inMenu: !!top && menu.contains(top) };
      });
      if (hit) {
        checked += 1;
        expect(hit.inMenu, "menu paints above the floating sidebar").toBe(true);
      }
      await page.keyboard.press("Escape");
      await page.waitForTimeout(250);
    }
    expect(checked, "at least one format-bar menu overlaps the sidebar").toBeGreaterThan(0);
  });

  test("Reduce Motion: revealing has no transition", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await seedFloating(page, true);
    await create(page, "Floating reduced");
    await setPaged(page, true);
    await page.getByRole("button", { name: "Toggle sidebar" }).click();
    await expect(shell(page)).toHaveClass(/is-floating/);
    const durations = await sidebar(page).evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(durations.split(",").every((d) => parseFloat(d) === 0)).toBe(true);
    await page.getByRole("button", { name: "Show sidebar" }).click();
    expect(await sidebar(page).evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  });

  test("split view falls back to the panel", async ({ page }) => {
    await seedFloating(page, true);
    await create(page, "Floating split");
    await setPaged(page, false);
    await expect(shell(page)).toHaveClass(/is-floating/);
    for (const title of ["First", "Second"]) {
      await page.getByRole("button", { name: "New section", exact: true }).click();
      await page.getByLabel("Title", { exact: true }).fill(title);
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
    const row = (title: string) =>
      page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title) });
    await row("First").click();
    await row("Second").click({ modifiers: ["ControlOrMeta"] });
    await expect(page.locator(".split-pane")).toHaveCount(2);
    await expect(shell(page)).not.toHaveClass(/is-floating/);
    await expect(sidebar(page)).not.toHaveCSS("background-color", TRANSPARENT);
  });

  test("a destination page falls back to the panel", async ({ page }) => {
    // Settings is a popover now, not a destination page; Bibliography is one.
    await seedFloating(page, true);
    await create(page, "Floating settings", "Chicago"); // Chicago: the sidebar has its Bibliography row
    await setPaged(page, true);
    await expect(shell(page)).toHaveClass(/is-floating/);
    await page.getByRole("complementary", { name: "Project sidebar" }).getByRole("button", { name: "Bibliography", exact: true }).click();
    await expect(shell(page)).not.toHaveClass(/is-floating/);
  });

  test("focus mode: the sidebar starts below the toolbar reveal band", async ({ page }) => {
    await seedFloating(page, true);
    await create(page, "Floating focus");
    await setPaged(page, false);
    const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
    await editor.click();
    await editor.press("ControlOrMeta+Shift+F");
    await expect(page.locator(".writer[data-focus-toolbar]")).toHaveCount(1);
    await settle(page);
    await expect(shell(page)).toHaveClass(/is-floating/);
    const band = await page.locator(".writer").evaluate((el) => {
      const s = getComputedStyle(el);
      const px = (v: string) => parseFloat(s.getPropertyValue(v));
      return el.getBoundingClientRect().top + px("--control-height") + 2 * px("--space-1");
    });
    await expect.poll(async () => (await rect(page, "aside.sidebar")).top).toBeGreaterThanOrEqual(band - 0.5);
    await expectClear(page, ".writing-surface");
  });
});

// SC-17: in "Scroll through sections" the floating sidebar is placed from the pane, not from the first sheet
// (which is a place-holder, or a live Section 1 far above while it holds the caret, once the writer is down
// the manuscript). Every case makes the layout measure again with the view down (a caret move changes the
// entry, a window resize re-measures) and compares with the same state at Section 1.
test.describe("floating sidebar: scrolling view", () => {
  const HEIGHT = 1415;

  async function openScrolling(page: Page, layout: "pages" | "continuous", count: number, width: number) {
    await page.setViewportSize({ width, height: HEIGHT });
    await seedFloating(page, true);
    await seedSections(page, { count, scroll: true });
    await page.evaluate((mode) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const proj = JSON.parse(localStorage.getItem(key)!);
      proj.pageLayout = { paper: "letter", margin: 96, ...(proj.pageLayout ?? {}), zoom: 100, mode };
      localStorage.setItem(key, JSON.stringify(proj));
    }, layout);
    await page.reload();
    await expect(page.getByRole("textbox", { name: /Writing editor/ }).first()).toBeVisible({ timeout: 60_000 });
    await expect(page.locator(".section-scroll")).toHaveCount(1);
    await expect(shell(page)).toHaveClass(/is-floating/);
    await settle(page);
  }

  async function scrollToSection(page: Page, n: number) {
    await page.evaluate((k) => {
      const s = document.querySelector(".writer-scroll")!;
      const el = document.querySelectorAll(".section-scroll > .section-slot")[k - 1];
      s.scrollTop += el.getBoundingClientRect().top - s.getBoundingClientRect().top;
    }, n);
    await settle(page);
  }

  async function caretInto(page: Page, n: number) {
    await page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true }).click();
    await settle(page);
  }

  /** Really down the manuscript: the view has moved and Section n is live and on screen. */
  async function expectDown(page: Page, n: number) {
    expect(await page.evaluate(() => document.querySelector(".writer-scroll")!.scrollTop)).toBeGreaterThan(300);
    await expect(page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true })).toBeInViewport();
  }

  const barBottom = async (page: Page) => (await rect(page, ".format-bar")).bottom;
  const edgeShift = (a: Box, b: Box) => Math.max(Math.abs(a.left - b.left), Math.abs(a.right - b.right));

  // The card's case. At 2560 px the margin is far wider than the sidebar, which is drawn at its own width
  // from the window's edge whatever is measured: only a lost float (or a top over the bar) can show here.
  for (const layout of ["continuous", "pages"] as const) {
    test(`2560 px, ${layout} view, 20 sections: after a measure made at Section 15 the sidebar still floats under the format bar, as at Section 1`, async ({ page }) => {
      await openScrolling(page, layout, 20, 2560);
      const top0 = await rect(page, "aside.sidebar");
      expect(top0.top).toBeGreaterThanOrEqual((await barBottom(page)) - 0.5);
      await scrollToSection(page, 15);
      await caretInto(page, 15);
      await expectDown(page, 15);
      await expect(shell(page)).toHaveClass(/is-floating/);
      await expect.poll(async () => edgeShift(await rect(page, "aside.sidebar"), top0),
        { message: "sidebar left and right at Section 15 against Section 1" }).toBeLessThanOrEqual(1);
      const down = await rect(page, "aside.sidebar");
      expect(down.top).toBeGreaterThanOrEqual((await barBottom(page)) - 0.5);
      expect(Math.abs(down.top - top0.top)).toBeLessThanOrEqual(1);
    });
  }

  // Widths at which the margin sets the sidebar's width (narrower than its own, wider than SIDEBAR_MIN), so
  // a measurement that is wrong while the view is down changes the sidebar or docks it.
  const WIDTH = { pages: 1400, continuous: 1200 } as const;
  const SIDEBAR_MIN = 190; // src/components/floating.ts: narrower than this, the sidebar docks
  const cases = [
    { count: 20, target: 15, caret: 15 },
    { count: 60, target: 45, caret: 45 },
    // The card's concern: Section 1 keeps the caret, so it stays live far above the view.
    { count: 60, target: 45, caret: 1 },
  ] as const;
  for (const layout of ["pages", "continuous"] as const) {
    for (const { count, target, caret } of cases) {
      const width = WIDTH[layout];
      const where = caret === 1 ? "caret left in Section 1" : `caret moved to Section ${target}`;
      test(`${width} px, ${layout} view, ${count} sections, ${where}: at Section ${target} the sidebar's place, and its place in a narrower window, match Section 1's`, async ({ page }) => {
        await openScrolling(page, layout, count, width);
        if (caret === 1) await caretInto(page, 1);
        const top0 = await rect(page, "aside.sidebar");
        expect(top0.top).toBeGreaterThanOrEqual((await barBottom(page)) - 0.5);
        expect(top0.right - top0.left, "the margin sets the sidebar's width here").toBeGreaterThan(SIDEBAR_MIN + 1);
        expect(top0.right - top0.left, "the margin sets the sidebar's width here").toBeLessThan(269);
        // The same narrower window with Section 1 at the top.
        await page.setViewportSize({ width: width - 40, height: HEIGHT });
        await expect.poll(async () => (await rect(page, "aside.sidebar")).right,
          { message: "the sidebar narrows with the window at Section 1" }).toBeLessThan(top0.right - 1);
        await settle(page);
        const narrowTop = await rect(page, "aside.sidebar");
        await page.setViewportSize({ width, height: HEIGHT });
        await expect.poll(async () => edgeShift(await rect(page, "aside.sidebar"), top0),
          { message: "the sidebar is back at Section 1" }).toBeLessThanOrEqual(1);

        await scrollToSection(page, target);
        if (caret === 1) {
          await expectDown(page, target);
          const first = page.locator(".section-scroll > .section-slot").first();
          await expect(first.locator(".ProseMirror")).toHaveCount(1);
          expect((await rect(page, ".section-scroll > .section-slot")).bottom).toBeLessThan(0);
        } else {
          await caretInto(page, caret);
          await expectDown(page, target);
          if (count > 24) await expect(page.locator(".section-scroll > .section-slot").first().locator(".ProseMirror")).toHaveCount(0);
          await expect(shell(page)).toHaveClass(/is-floating/);
          await expect.poll(async () => edgeShift(await rect(page, "aside.sidebar"), top0),
            { message: `sidebar left and right at Section ${target} against Section 1` }).toBeLessThanOrEqual(1);
        }
        // The same narrower window with the view down.
        await page.setViewportSize({ width: width - 40, height: HEIGHT });
        await expect(shell(page)).toHaveClass(/is-floating/);
        await expect.poll(async () => edgeShift(await rect(page, "aside.sidebar"), narrowTop),
          { message: `narrower window: sidebar left and right at Section ${target} against Section 1` }).toBeLessThanOrEqual(1);
        const down = await rect(page, "aside.sidebar");
        expect(down.top).toBeGreaterThanOrEqual((await barBottom(page)) - 0.5);
        expect(Math.abs(down.top - top0.top)).toBeLessThanOrEqual(1);
      });
    }
  }
});

// Screenshots for the review (light/dark x Plain/Color x page/continuous, and
// the narrow fallback). PW_SHOTS_DIR points them at the task's cache folder.
/** Several sections with text, open on the editor pages. */
async function openEditorPages(page: Page, title: string) {
  await create(page, title);
  for (const name of ["Second part", "Third part", "Fourth part"]) {
    await page.getByRole("button", { name: "New section", exact: true }).click();
    await page.getByLabel("Title", { exact: true }).fill(name);
    await page.getByRole("button", { name: "Save", exact: true }).click();
  }
  // WS-17: seedBlocks rewrites the saved project and reloads; wait until the new sections are saved (no journal
  // left), or the journal wins on reload and they come back empty.
  await expect.poll(() => page.evaluate(() => {
    if (Object.keys(localStorage).some((k) => k.startsWith("folio.recovery."))) return -1;
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."));
    return key ? JSON.parse(localStorage.getItem(key)!).entries.filter((e: { kind: string }) => e.kind === "section").length : -1;
  })).toBeGreaterThanOrEqual(4);
  await seedBlocks(page, dense(8));
  await expect(page.locator(".editor-paper").first()).toBeVisible();
  await settle(page);
}

test.describe("floating sidebar: editor pages", () => {
  test.use({ viewport: { width: 1600, height: 900 } });

  test("starts at the top of the writing area, shows the Manuscript heading, clear of the text, stays put on scroll", async ({ page }, testInfo) => {
    await seedFloating(page, true);
    await openEditorPages(page, "Floating pages");
    await expect(shell(page)).toHaveClass(/is-floating/);
    const area = await rect(page, ".writer-scroll");
    const title = await rect(page, "aside.sidebar .sidebar-title-row");
    expect(title.top - area.top, `title top ${title.top} vs writing area top ${area.top}`).toBeLessThan(60);
    const heading = page.locator("aside.sidebar .sidebar-groups .group-title", { hasText: "Manuscript" }).first();
    await expect(heading).toBeVisible();
    // The heading is not clipped by the scroll-fade mask or the box.
    const side = await rect(page, "aside.sidebar");
    const h = await heading.evaluate((el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
    expect(h.top).toBeGreaterThanOrEqual(side.top);
    expect(h.bottom).toBeLessThanOrEqual(side.bottom);
    const groups = await rect(page, "aside.sidebar .sidebar-groups");
    expect(h.top).toBeGreaterThanOrEqual(groups.top - 0.5);
    expect(h.bottom).toBeLessThanOrEqual(groups.bottom + 0.5);
    const boxes = await page.locator(".editor-paper").evaluateAll((els) =>
      els.map((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; }));
    expect(boxes.length).toBeGreaterThanOrEqual(1);
    for (const b of boxes) expect(intersects(side, { ...b, top: -1e6, bottom: 1e6 })).toBe(false);
    expect(side.bottom).toBeCloseTo(page.viewportSize()!.height, 0); // FP38: down to the window's bottom, like the docked one
    await page.screenshot({ path: testInfo.outputPath("editor-before-scroll.png") });
    // Scrolling the editor leaves the sidebar where it was.
    await page.locator(".writer-scroll").evaluate((el) => { el.scrollTop = 600; });
    await settle(page);
    const after = await rect(page, "aside.sidebar");
    expect(after.top).toBeCloseTo(side.top, 0);
    expect(after.bottom).toBeCloseTo(side.bottom, 0);
    await expect(heading).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("editor-after-scroll.png") });
  });

  test("page view (the default): clear of every sheet at 1600; at 1100 it falls back or is clear", async ({ page }) => {
    await seedFloating(page, true);
    await openEditorPages(page, "Floating editor pages");
    await expect(page.locator(".is-paged .page-sheet").first()).toBeVisible();
    await expect(shell(page)).toHaveClass(/is-floating/);
    const sheets = async () => page.locator(".editor-paper .page-sheet").evaluateAll((els) =>
      els.map((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; }));
    let side = await rect(page, "aside.sidebar");
    for (const b of await sheets()) {
      expect(side.right + GAP, `sidebar right ${side.right} vs sheet left ${b.left}`).toBeLessThanOrEqual(b.left + 0.5);
    }
    await page.setViewportSize({ width: 1100, height: 900 });
    await settle(page);
    if (await shell(page).evaluate((el) => el.classList.contains("is-floating"))) {
      side = await rect(page, "aside.sidebar");
      for (const b of await sheets()) expect(intersects(side, { ...b, top: -1e6, bottom: 1e6 })).toBe(false);
    } else {
      await expect(sidebar(page)).not.toHaveCSS("background-color", TRANSPARENT);
    }
  });

  test("a narrow window falls back to the normal panel", async ({ page }) => {
    await seedFloating(page, true);
    await page.setViewportSize({ width: 1040, height: 800 });
    await openEditorPages(page, "Floating editor narrow");
    await expect(shell(page)).not.toHaveClass(/is-floating/);
    await expect(sidebar(page)).not.toHaveCSS("background-color", TRANSPARENT);
  });
});

test.describe("floating sidebar screenshots", () => {
  test.use({ viewport: { width: 1600, height: 900 } });

  test("light/dark, Plain/Color, page/continuous", async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    const dir = process.env.PW_SHOTS_DIR;
    const out = (name: string) => (dir ? `${dir}/${name}` : testInfo.outputPath(name));
    await seedFloating(page, true);
    await create(page, "Floating screens");
    const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
    await editor.click();
    await editor.pressSequentially("The margin holds the sidebar; the text stays clear.");
    for (const palette of ["plain", "color"]) {
      for (const theme of ["light", "dark"]) {
        await page.evaluate(
          ([t, p]) => localStorage.setItem("folio.workspace.appearance", JSON.stringify({ theme: t, palette: p })),
          [theme, palette],
        );
        await page.reload();
        await expect(editor).toBeVisible();
        for (const paged of [true, false]) {
          await setPaged(page, paged);
          await expect(shell(page)).toHaveClass(/is-floating/);
          await page.screenshot({ path: out(`floating-${palette}-${theme}-${paged ? "page" : "continuous"}.png`) });
        }
      }
    }
    await page.evaluate(() =>
      localStorage.setItem("folio.workspace.appearance", JSON.stringify({ theme: "light", palette: "plain" })),
    );
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.reload();
    await expect(editor).toBeVisible();
    await setPaged(page, true);
    await expect(shell(page)).not.toHaveClass(/is-floating/);
    await page.screenshot({ path: out("floating-narrow-fallback.png") });
  });
});

// ---------------------------------------------------------------------------
// UI wave 5, C5: the citation card. With floating on and room in the RIGHT
// margin, the Research heading and a footnote number open a one-citation card
// at the top right of the workspace instead of the research panel. Sidebar
// rows for a source or note, the card's own link and every case without room
// (narrow window, split view) use the full panel exactly as before.

const crossrefWork = {
  status: "ok",
  message: {
    type: "journal-article",
    DOI: "10.1234/example",
    title: ["Narrative Structure in Practice"],
    "container-title": ["Journal of Examples"],
    author: [
      { given: "Jane", family: "Smith" },
      { given: "Omar", family: "Reyes" },
    ],
    volume: "12",
    issue: "3",
    page: "45-67",
    issued: { "date-parts": [[2024, 5, 2]] },
  },
};

const mockCrossref = (page: Page) =>
  page.route("https://api.crossref.org/works/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(crossrefWork),
    }),
  );

const card = (page: Page) => page.locator(".citation-card");
const aside = (page: Page) => page.locator(".research-aside");
const writingEditor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const researchHeader = (page: Page) => page.locator(".group-title").filter({ hasText: /^Research$/ });

/** The saved project (src/storage.ts keeps it under folio.preview.project.<id>). */
async function storedProject(page: Page) {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."));
    return key ? JSON.parse(localStorage.getItem(key)!) : null;
  });
}

/** A writing project with text, in page view, floating seeded as asked. */
async function writingProject(page: Page, title: string, floating: boolean) {
  await seedFloating(page, floating);
  await mockCrossref(page);
  await create(page, title);
  await setPaged(page, true);
  await writingEditor(page).click();
  await writingEditor(page).pressSequentially("Evidence here.");
}

/** Card: DOI lookup -> preview -> Cite here. */
async function citeDoiInCard(page: Page) {
  await researchHeader(page).click();
  await expect(card(page)).toBeVisible();
  await page.getByLabel("DOI, ISBN or web address", { exact: true }).fill("10.1234/example");
  await card(page).getByRole("button", { name: "Look up", exact: true }).click();
  await expect(card(page)).toHaveAttribute("data-stage", "preview");
  await card(page).getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(card(page)).toHaveAttribute("data-stage", "cited");
  await expect(writingEditor(page).locator("[data-footnote-id]")).toHaveCount(1);
}

/** Research data with ids replaced by their position, for a flow-to-flow compare. */
function normalise(project: any) {
  const research = project.research;
  const sourceIds = research.sources.map((s: any) => s.id);
  const footnoteIds = research.footnotes.map((f: any) => f.id);
  const section = project.entries.find((e: any) => e.kind === "section");
  return {
    sources: research.sources.map(({ id: _id, ...rest }: any) => rest),
    footnotes: research.footnotes.map(({ id: _id, sourceId, ...rest }: any) => ({
      ...rest,
      source: sourceId === undefined ? "none" : sourceIds.indexOf(sourceId),
    })),
    text: JSON.stringify(section.content).replace(
      /"id":"([^"]+)"/g,
      (_m: string, id: string) => `"id":"fn${footnoteIds.indexOf(id)}"`,
    ),
  };
}

const cardRect = (page: Page) => rect(page, ".citation-card");

/** Tab forward until focus is inside the card (a few stops: the footnote row, then the card). */
async function tabIntoCard(page: Page) {
  for (let i = 0; i < 10; i++) {
    if (await page.evaluate(() => !!document.activeElement?.closest(".citation-card"))) return;
    await page.keyboard.press(tabKey(page));
  }
  expect(await page.evaluate(() => !!document.activeElement?.closest(".citation-card"))).toBe(true);
}

test.describe("citation card", () => {
  test.use({ viewport: { width: 1600, height: 900 } });

  test("the Research heading opens the card at the top right, clear of the page and the bars", async ({ page }) => {
    await writingProject(page, "Card placement", true);
    // The card arrives by its outer box, for 180 ms; `cardRuns` collects what that box was asked to play.
    await page.evaluate(() => {
      const runs: unknown[] = ((window as any).cardRuns = []);
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        const a = animate.apply(this, args);
        if (this.matches(".citation-card-float")) runs.push(a.effect?.getTiming().duration);
        return a;
      };
    });
    await researchHeader(page).click();
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toHaveAttribute("data-stage", "new");
    await expect(aside(page)).toHaveCount(0);
    await expect(page.locator(".aside-resizer")).toHaveCount(0);
    // A pointer open animates; the lookup field has focus.
    expect(await page.evaluate(() => (window as any).cardRuns)).toEqual([180]);
    await expect(page.getByLabel("DOI, ISBN or web address", { exact: true })).toBeFocused();
    await settle(page);
    const box = await cardRect(page);
    const ws = await rect(page, ".workspace");
    const sheet = await rect(page, ".editor-paper");
    const bar = await rect(page, ".format-bar");
    const footer = await rect(page, ".pane-footer");
    expect(Math.abs(box.right - (ws.right - GAP))).toBeLessThanOrEqual(1);
    expect(box.top).toBeGreaterThanOrEqual(bar.bottom - 0.5);
    expect(box.left - GAP).toBeGreaterThanOrEqual(sheet.right - 0.5);
    expect(box.bottom).toBeLessThanOrEqual(footer.top + 0.5);
    // The topbar (Toggle sidebar, Snapshot, export) is never covered.
    for (const button of await page.locator(".topbar button").all()) {
      const b = await button.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      });
      expect(intersects(box, b)).toBe(false);
    }
    expect(intersects(box, bar)).toBe(false);
    // The sidebar still floats (no aside took the right side).
    await expect(shell(page)).toHaveClass(/is-floating/);
  });

  test("no drift: DOI -> preview -> Cite here stores what the panel stores", async ({ browser }) => {
    const run = async (floating: boolean) => {
      const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
      const page = await context.newPage();
      await writingProject(page, "Drift " + (floating ? "card" : "panel"), floating);
      if (floating) await citeDoiInCard(page);
      else {
        await researchHeader(page).click();
        await expect(aside(page)).toBeVisible();
        await expect(card(page)).toHaveCount(0);
        await page.getByRole("textbox", { name: "DOI, ISBN, or web address" }).fill("10.1234/example");
        await page.getByRole("button", { name: "Look up", exact: true }).click();
        await expect(page.locator(".research-status")).toHaveText("Found on Crossref -- review the details");
        await page.getByRole("button", { name: "Cite here", exact: true }).click();
        await expect(writingEditor(page).locator("[data-footnote-id]")).toHaveCount(1);
      }
      await expect.poll(async () => (await storedProject(page))?.research?.footnotes?.length ?? 0, { timeout: 15000 }).toBe(1);
      await settle(page);
      const project = await storedProject(page);
      await context.close();
      return project;
    };
    const panel = await run(false);
    const viaCard = await run(true);
    // Anchored: the footnote cites the looked-up source and the source holds Crossref's data.
    for (const p of [panel, viaCard]) {
      const [source] = p.research.sources;
      const [footnote] = p.research.footnotes;
      expect(footnote.sourceId).toBeDefined();
      expect(footnote.sourceId).toBe(source.id);
      expect(source).toMatchObject({
        title: "Narrative Structure in Practice",
        authors: ["Jane Smith", "Omar Reyes"],
        journal: "Journal of Examples",
        volume: "12",
        issue: "3",
        pages: "45–67",
        year: "2024",
        doi: "10.1234/example",
      });
    }
    expect(normalise(viaCard)).toEqual(normalise(panel));
  });

  test("Add another gives an empty lookup with focus", async ({ page }) => {
    await writingProject(page, "Card add another", true);
    await citeDoiInCard(page);
    // After Cite here focus moves to the card's Page field. A cited note no longer
    // opens its empty text field, which hid the citation (v0.2.1; replaces decision C5).
    await settle(page);
    await expect(page.locator(".footnote-input")).toHaveCount(0);
    await expect(page.getByLabel("Page", { exact: true })).toBeFocused();
    await expect(card(page)).toHaveAttribute("data-stage", "cited");
    expect(await writingEditor(page).evaluate((el) => el.textContent)).toMatch(/^Evidence here\.1/);
    await card(page).getByRole("button", { name: "Add another", exact: true }).click();
    await expect(card(page)).toHaveAttribute("data-stage", "new");
    const lookup = page.getByLabel("DOI, ISBN or web address", { exact: true });
    await expect(lookup).toHaveValue("");
    await expect(lookup).toBeFocused();
  });

  test("a footnote number opens its card; Page edits the locator; Escape returns to the editor", async ({ page }) => {
    await writingProject(page, "Card footnote", true);
    await citeDoiInCard(page);
    await page.getByLabel("Page", { exact: true }).fill("45");
    await card(page).getByRole("button", { name: "Done", exact: true }).click();
    await expect(card(page)).toHaveCount(0);
    await writingEditor(page).locator("[data-footnote-id]").first().click();
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toHaveAttribute("data-stage", "cited");
    await expect(card(page)).toHaveAccessibleName("Edit citation");
    await expect(card(page).getByRole("heading")).toHaveText("Edit citation");
    await expect(aside(page)).toHaveCount(0);
    const pageField = page.getByLabel("Page", { exact: true });
    await expect(pageField).toHaveValue("45");
    await expect(pageField).toBeFocused();
    await pageField.fill("52");
    await expect
      .poll(async () => (await storedProject(page))?.research?.footnotes?.[0]?.locator, { timeout: 15000 })
      .toBe("52");
    await page.keyboard.press("Escape");
    await expect(card(page)).toHaveCount(0);
    await expect(writingEditor(page)).toBeFocused();
  });

  test("the card's link opens the full panel with the source expanded; its X closes it", async ({ page }) => {
    await writingProject(page, "Card link", true);
    await citeDoiInCard(page);
    await card(page).getByRole("button", { name: "Open full research panel", exact: true }).click();
    await expect(card(page)).toHaveCount(0);
    await expect(aside(page)).toBeVisible();
    await expect(aside(page).getByLabel("Title", { exact: true })).toHaveValue("Narrative Structure in Practice");
    await page.getByRole("button", { name: "Close research", exact: true }).click();
    await expect(aside(page)).toHaveCount(0);
    // The heading opens the card again after the panel closed.
    await researchHeader(page).click();
    await expect(card(page)).toBeVisible();
  });

  test("source and note rows in the sidebar open the full panel", async ({ page }) => {
    await writingProject(page, "Card rows", true);
    await citeDoiInCard(page);
    await card(page).getByRole("button", { name: "Done", exact: true }).click();
    await page.locator(".sidebar .entry-main").filter({ hasText: /Narrative Structure/ }).first().click();
    await expect(aside(page)).toBeVisible();
    await expect(card(page)).toHaveCount(0);
  });

  test("a narrow window falls back to the research panel", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await writingProject(page, "Card narrow", true);
    await researchHeader(page).click();
    await expect(aside(page)).toBeVisible();
    await expect(card(page)).toHaveCount(0);
  });

  test("narrowing the window while the card is open swaps it for the panel", async ({ page }) => {
    await writingProject(page, "Card narrowing", true);
    await researchHeader(page).click();
    await expect(card(page)).toBeVisible();
    await page.setViewportSize({ width: 1100, height: 800 });
    await settle(page);
    await expect(aside(page)).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    await expect(page.locator(".aside-resizer")).toHaveCount(1);
  });

  test("T5: a 1240 window at 75 %: the docked sidebar's room counts, so the sidebar floats and Research opens the card", async ({ page }) => {
    await page.setViewportSize({ width: 1240, height: 840 });
    await writingProject(page, "Fit freed room", true);
    await setZoom(page, 75);
    await settle(page);
    await expect(shell(page)).toHaveClass(/is-floating/);
    await expectClear(page, ".editor-paper");
    await researchHeader(page).click();
    await expect(card(page)).toBeVisible();
    await expect(aside(page)).toHaveCount(0);
  });

  test("T5: widening the window while the research panel is open hands it back to the card", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await writingProject(page, "Card widened", true);
    await researchHeader(page).click();
    await expect(aside(page)).toBeVisible();
    await page.setViewportSize({ width: 1600, height: 900 });
    await settle(page);
    await expect(card(page)).toBeVisible();
    await expect(aside(page)).toHaveCount(0);
  });

  test("T5: a toast raised while the card is open never covers the card or the sheet", async ({ page }) => {
    await writingProject(page, "Toast card", true);
    await researchHeader(page).click();
    await expect(card(page)).toBeVisible();
    await page.getByRole("button", { name: "Snapshot", exact: true }).click();
    await page.getByLabel("Snapshot name").fill("A snapshot while the card is open");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator(".notice")).toBeVisible();
    await settle(page);
    const toast = await rect(page, ".notice");
    const box = await cardRect(page);
    expect(intersects(toast, box)).toBe(false);
    // Wave 6 R: it moves left of the card only when the card reaches its corner, so it never lands on the sheet.
    expect(intersects(toast, await rect(page, ".editor-paper"))).toBe(false);
  });

  test("T5: on a short window the card reaches the toast's corner, so the toast sits left of it", async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 420 });
    await writingProject(page, "Toast short", true);
    await researchHeader(page).click();
    await expect(card(page)).toBeVisible();
    await page.getByRole("button", { name: "Snapshot", exact: true }).click();
    await page.getByLabel("Snapshot name").fill("Short window snapshot");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator(".notice")).toBeVisible();
    await settle(page);
    const toast = await rect(page, ".notice");
    const box = await cardRect(page);
    expect(box.bottom + GAP).toBeGreaterThan(420 - GAP - 80);
    expect(intersects(toast, box)).toBe(false);
    expect(toast.right).toBeLessThanOrEqual(box.left - GAP + 0.5);
  });

  test("T5: a toast raised while the research panel is open sits left of the panel", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await writingProject(page, "Toast panel", true);
    await researchHeader(page).click();
    await expect(aside(page)).toBeVisible();
    await page.getByRole("button", { name: "Snapshot", exact: true }).click();
    await page.getByLabel("Snapshot name").fill("A snapshot while the panel is open");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator(".notice")).toBeVisible();
    await settle(page);
    const toast = await rect(page, ".notice");
    const panel = await rect(page, ".research-aside");
    expect(intersects(toast, panel)).toBe(false);
  });

  // T229 r2 reject: page view 100 %, Research opened at 940 then widened, flipped forever between
  // "sidebar floating + panel" and "sidebar docked + card over the sheet". Both sides are now judged
  // together, so each width has one steady state that never covers the sheet.
  for (const [label, widths] of [
    ["widening", [940, 1000, 1100, 1240, 1400, 1600]],
    ["narrowing", [1600, 1400, 1240, 1100, 1000, 940]],
  ] as const) {
    test(`T5: page view, Research open, ${label}: one steady state per width, never over the sheet`, async ({ page }) => {
      await page.setViewportSize({ width: widths[0], height: 800 });
      await writingProject(page, `Coupled fit ${label}`, true);
      await settle(page);
      if (widths[0] < 1000) {
        // WS-17: under about 996 px the workspace fit tucks the sidebar (WS-1); bring it out from its edge, as a
        // writer would, to reach the Research heading.
        await expect(page.locator(".sidebar-shell.is-overlay:not(.is-revealed)")).toHaveCount(1);
        await page.getByRole("button", { name: "Show sidebar" }).click();
        await expect(shell(page)).toHaveClass(/is-revealed/);
      }
      await researchHeader(page).click();
      await settle(page);
      for (const w of widths) {
        await page.setViewportSize({ width: w, height: 800 });
        await settle(page);
        await settle(page);
        const states = new Set<string>();
        const samples = w >= 1400 ? 15 : 3;
        for (let i = 0; i < samples; i++) {
          const s = await page.evaluate(() => {
            const r = (q: string) => {
              const e = document.querySelector(q);
              if (!e) return null;
              const b = e.getBoundingClientRect();
              return { left: b.left, right: b.right, top: b.top, bottom: b.bottom };
            };
            return {
              floating: !!document.querySelector(".sidebar-shell.is-floating"),
              side: r("aside.sidebar"),
              card: r(".citation-card"),
              panel: !!document.querySelector(".research-aside"),
              sheet: r(".editor-paper"),
            };
          });
          states.add(`${w}: floating=${s.floating} card=${!!s.card} panel=${s.panel}`);
          expect(s.sheet).not.toBeNull();
          if (s.floating && s.side) expect(s.side.right + GAP, `${w}: sidebar right ${s.side.right} vs sheet left ${s.sheet!.left}`).toBeLessThanOrEqual(s.sheet!.left + 0.5);
          if (s.card) expect(s.card.left - GAP, `${w}: card left ${s.card.left} vs sheet right ${s.sheet!.right}`).toBeGreaterThanOrEqual(s.sheet!.right - 0.5);
          expect(!!s.card || s.panel, `${w}: research shows as card or panel`).toBe(true);
          await page.waitForTimeout(200);
        }
        expect([...states], `${w}: the state must not change while the window stands still`).toHaveLength(1);
        // At 1600 both fit together (margins 392): the sidebar floats and Research is the card.
        if (w === 1600) expect([...states][0]).toBe("1600: floating=true card=true panel=false");
      }
    });
  }

  test("floating off: the research panel as before", async ({ page }) => {
    await writingProject(page, "Card off", false);
    await researchHeader(page).click();
    await expect(aside(page)).toBeVisible();
    await expect(page.locator(".aside-resizer")).toHaveCount(1);
    await expect(card(page)).toHaveCount(0);
  });

  test("Reduce Motion: the card opens without a transition", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await writingProject(page, "Card reduced", true);
    await researchHeader(page).click();
    await expect(card(page)).toBeVisible();
    const durations = await card(page).evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(durations.split(",").every((d) => parseFloat(d) === 0)).toBe(true);
    expect(await card(page).evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  });

  test("keyboard only: manual entry, Cite here, Add another, Escape returns focus", async ({ page }) => {
    await writingProject(page, "Card keyboard", true);
    await page.evaluate(() => {
      const runs: unknown[] = ((window as any).cardRuns = []);
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        const a = animate.apply(this, args);
        if (this.matches(".citation-card-float")) runs.push(a.effect?.getTiming().duration);
        return a;
      };
    });
    await researchHeader(page).focus();
    await page.keyboard.press("Enter");
    await expect(card(page)).toBeVisible();
    // A key open never animates.
    expect(await page.evaluate(() => (window as any).cardRuns)).toEqual([]);
    await expect(page.getByLabel("DOI, ISBN or web address", { exact: true })).toBeFocused();
    const tabTo = async (name: string) => {
      for (let i = 0; i < 40; i++) {
        const label = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          return el?.getAttribute("aria-label") ?? el?.textContent?.trim() ?? "";
        });
        if (label === name) return;
        await page.keyboard.press(tabKey(page));
      }
      throw new Error("never reached " + name);
    };
    await tabTo("Enter manually");
    await page.keyboard.press("Enter");
    await expect(card(page)).toHaveAttribute("data-stage", "preview");
    const focusedId = await page.evaluate(() => document.activeElement?.id ?? "");
    expect(focusedId).toMatch(/-(authors|title)$/);
    await page.keyboard.type("Charles Yu");
    await tabTo("Cite here");
    await page.keyboard.press("Enter");
    await expect(card(page)).toHaveAttribute("data-stage", "cited");
    // The footnote lands at the caret, after the text typed before opening.
    const marker = writingEditor(page).locator("[data-footnote-id]");
    await expect(marker).toHaveCount(1);
    expect(await writingEditor(page).evaluate((el) => el.textContent)).toMatch(/^Evidence here\.1/);
    // Focus moves to the card's Page field (v0.2.1; replaces decision C5).
    await expect(page.locator(".footnote-input")).toHaveCount(0);
    await expect(card(page)).toHaveAttribute("data-stage", "cited");
    await expect(page.getByLabel("Page", { exact: true })).toBeFocused();
    await page.keyboard.type("9");
    await tabTo("Add another");
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("DOI, ISBN or web address", { exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(card(page)).toHaveCount(0);
    await expect(researchHeader(page)).toBeFocused();
    await expect
      .poll(async () => (await storedProject(page))?.research?.footnotes?.[0]?.locator, { timeout: 15000 })
      .toBe("9");
    expect((await storedProject(page)).research.sources[0].authors).toEqual(["Charles Yu"]);
  });

  test("focus mode: the card sits below the reveal band and the revealed toolbar does not cover it", async ({ page }) => {
    await writingProject(page, "Card focus", true);
    await writingEditor(page).press("ControlOrMeta+Shift+F");
    await expect(page.locator(".writer[data-focus-toolbar]")).toHaveCount(1);
    await settle(page);
    await researchHeader(page).click();
    await expect(card(page)).toBeVisible();
    const band = await page.locator(".writer").evaluate((el) => {
      const s = getComputedStyle(el);
      const px = (v: string) => parseFloat(s.getPropertyValue(v));
      return el.getBoundingClientRect().top + px("--control-height") + 2 * px("--space-1");
    });
    await expect.poll(async () => (await cardRect(page)).top).toBeGreaterThanOrEqual(band - 0.5);
    // Reveal the toolbar with the pointer at the top of the writer.
    const writer = await rect(page, ".writer");
    await page.mouse.move(800, writer.top + 4);
    await settle(page);
    expect(intersects(await cardRect(page), await rect(page, ".format-bar"))).toBe(false);
  });

  test("split view: the heading and a footnote number open the panel", async ({ page }) => {
    await writingProject(page, "Card split", true);
    await citeDoiInCard(page);
    await card(page).getByRole("button", { name: "Done", exact: true }).click();
    await page.getByRole("button", { name: "New section", exact: true }).click();
    await page.getByLabel("Title", { exact: true }).fill("Second");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const rows = page.locator(".sidebar [data-group=\"manuscript\"] .entry-main");
    await rows.first().click();
    await page.locator(".sidebar .entry-main").filter({ hasText: /^Second/ }).click({ modifiers: ["ControlOrMeta"] });
    await expect(page.locator(".split-pane")).toHaveCount(2);
    await researchHeader(page).click();
    await expect(aside(page)).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Close research", exact: true }).click();
    const footnote = page.locator(".split-pane [data-footnote-id]").first();
    const id = await footnote.getAttribute("data-footnote-id");
    await footnote.click();
    await expect(aside(page)).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    // The panel focuses the clicked footnote, not another one.
    await expect(aside(page).locator(`[data-research-id="${id}"]`)).toBeFocused();
  });
});

// Card screenshots (light/dark x Plain/Color): new, preview, cited, opened from
// a footnote, focus mode, and the narrow fallback. PW_SHOTS_DIR as above.
test.describe("citation card screenshots", () => {
  test.use({ viewport: { width: 1600, height: 900 } });

  test("card states in light/dark, Plain/Color", async ({ page }, testInfo) => {
    test.setTimeout(300_000);
    const dir = process.env.PW_SHOTS_DIR;
    const out = (name: string) => (dir ? `${dir}/${name}` : testInfo.outputPath(name));
    await writingProject(page, "Card screens", true);
    await citeDoiInCard(page);
    await card(page).getByRole("button", { name: "Done", exact: true }).click();
    for (const palette of ["plain", "color"]) {
      for (const theme of ["light", "dark"]) {
        await page.evaluate(
          ([t, p]) => localStorage.setItem("folio.workspace.appearance", JSON.stringify({ theme: t, palette: p })),
          [theme, palette],
        );
        await page.reload();
        await expect(writingEditor(page)).toBeVisible();
        await setPaged(page, true);
        const tag = `${palette}-${theme}`;
        await researchHeader(page).click();
        await expect(card(page)).toHaveAttribute("data-stage", "new");
        await settle(page);
        await page.screenshot({ path: out(`card-new-${tag}.png`) });
        await page.getByLabel("DOI, ISBN or web address", { exact: true }).fill("10.1234/example");
        await card(page).getByRole("button", { name: "Look up", exact: true }).click();
        await expect(card(page)).toHaveAttribute("data-stage", "preview");
        await settle(page);
        await page.screenshot({ path: out(`card-preview-${tag}.png`) });
        await card(page).getByRole("button", { name: "Cite here", exact: true }).click();
        await expect(card(page)).toHaveAttribute("data-stage", "cited");
        await settle(page);
        await page.screenshot({ path: out(`card-cited-${tag}.png`) });
        await card(page).getByRole("button", { name: "Close citation card", exact: true }).click();
        await expect(card(page)).toHaveCount(0);
        await writingEditor(page).locator("[data-footnote-id]").first().click();
        await expect(card(page)).toHaveAttribute("data-stage", "cited");
        await settle(page);
        await page.screenshot({ path: out(`card-footnote-${tag}.png`) });
        await page.keyboard.press("Escape");
        await writingEditor(page).press("ControlOrMeta+Shift+F");
        await expect(page.locator(".writer[data-focus-toolbar]")).toHaveCount(1);
        await researchHeader(page).click();
        await expect(card(page)).toBeVisible();
        await settle(page);
        await page.screenshot({ path: out(`card-focus-${tag}.png`) });
        await page.keyboard.press("Escape");
        await writingEditor(page).press("ControlOrMeta+Shift+F");
        await expect(page.locator(".writer[data-focus-toolbar]")).toHaveCount(0);
      }
    }
    await page.evaluate(() =>
      localStorage.setItem("folio.workspace.appearance", JSON.stringify({ theme: "light", palette: "plain" })),
    );
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.reload();
    await expect(writingEditor(page)).toBeVisible();
    await setPaged(page, true);
    await researchHeader(page).click();
    await expect(aside(page)).toBeVisible();
    await settle(page);
    await page.screenshot({ path: out("card-narrow-fallback.png") });
  });
});

test.describe("floating sidebar: zoomed continuous view", () => {
  test.use({ viewport: { width: 1600, height: 800 } });
  const widths = [940, 980, 1020, 1040, 1060, 1080, 1100, 1140, 1180, 1240, 1300, 1400, 1500, 1600];

  for (const zoom of [125, 150]) {
    test(`continuous view at ${zoom} %: never over the text, same state resizing up and down`, async ({ page }) => {
      await seedFloating(page, true);
      await create(page, `Floating cont ${zoom}`);
      await setPaged(page, false);
      const ed = page.getByRole("textbox", { name: "Writing editor", exact: true });
      await ed.click();
      await ed.pressSequentially("A line of text for the column.");
      await setZoom(page, zoom);
      await settle(page);
      const state = async (w: number) => {
        await page.setViewportSize({ width: w, height: 800 });
        await settle(page);
        await settle(page);
        const floating = await shell(page).evaluate((el) => el.classList.contains("is-floating"));
        if (floating) await expectClear(page, ".writing-surface");
        return floating;
      };
      const up: Record<number, boolean> = {};
      const down: Record<number, boolean> = {};
      for (const w of widths) up[w] = await state(w);
      for (const w of [...widths].reverse()) down[w] = await state(w);
      expect(down).toEqual(up);
    });
  }
});

test.describe("WS-10: floating mode agrees with the working column", () => {
  async function measureFloatingBand(page: Page) {
    return page.evaluate(() => {
      const box = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
      };
      const bar = document.querySelector(".writer > .format-bar")!;
      const groups = [...bar.querySelectorAll(":scope > .toolbar-group")];
      const last = groups[groups.length - 1];
      const end = bar.querySelector(":scope > .toolbar-group.is-end")!;
      const barStyle = getComputedStyle(bar);
      const paper = box(document.querySelector(".editor-paper")!);
      const footer = document.querySelector('.pane-footer[data-side="single"]')!;
      const footerStyle = getComputedStyle(footer);
      const footItems = [...footer.children].map(box).filter((b) => b.width > 0);
      const sidebar = document.querySelector(".sidebar-shell.is-floating .sidebar");
      const b = box(bar);
      return {
        groupLeft: box(groups[0]).left,
        groupRight: box(last).right + parseFloat(getComputedStyle(last).marginRight),
        bandLeft: b.left + parseFloat(barStyle.paddingLeft),
        bandRight: b.right - parseFloat(barStyle.paddingRight),
        slack: box(end).left - box(end.previousElementSibling!).right,
        more: bar.querySelectorAll('[aria-label="More formatting"]').length,
        overflow: bar.scrollWidth - bar.clientWidth,
        paperCentre: (paper.left + paper.right) / 2,
        footLeft: Math.min(...footItems.map((c) => c.left)),
        footItems,
        groupBoxes: groups.map(box),
        edge: parseFloat(footerStyle.getPropertyValue("--edge")) || 24,
        sidebarBox: sidebar ? box(sidebar) : null,
      };
    });
  }

  for (const size of [
    { width: 2560, height: 1415 },
    { width: 1600, height: 900 },
  ] as const) {
    test(`WS-10 (a)-(d): floating sidebar agrees with working column at ${size.width} x ${size.height}`, async ({ page }) => {
      await page.setViewportSize(size);
      await seedFloating(page, true);
      await create(page, `WS10 ${size.width}`);
      await expect(shell(page)).toHaveClass(/is-floating/);
      await expect.poll(async () => (await measureFloatingBand(page)).slack).toBeLessThanOrEqual(12);
      const m = await measureFloatingBand(page);

      // (a) Format bar groups lie inside the working column, centred over the page.
      expect(m.more, "no More formatting").toBe(0);
      expect(m.overflow, "bar groups fit inside bar").toBeLessThanOrEqual(0);
      expect(m.slack, "working column active").toBeLessThanOrEqual(12);
      expect(Math.abs((m.groupLeft + m.groupRight) / 2 - m.paperCentre), "band centre vs paper centre").toBeLessThanOrEqual(2);

      // (b) Footer first text starts within 2 px of max(column left, sidebar right + --edge), never left of sidebar right + --edge.
      expect(m.sidebarBox, "floating sidebar is present").not.toBeNull();
      const sidebarClear = m.sidebarBox!.right + m.edge;
      expect(m.footLeft, "footer clear of floating sidebar + --edge").toBeGreaterThanOrEqual(sidebarClear - 1);
      const expectedFootLeft = Math.max(sidebarClear, m.bandLeft);
      expect(Math.abs(m.footLeft - expectedFootLeft), `footer left (${m.footLeft}) vs max(sidebar+edge, columnLeft) (${expectedFootLeft})`).toBeLessThanOrEqual(2);

      // (c) Floating sidebar does not overlap the format bar's controls or the footer's text.
      for (const g of m.groupBoxes) {
        expect(intersects(m.sidebarBox!, g), "sidebar does not overlap format bar controls").toBe(false);
      }
      for (const item of m.footItems) {
        expect(intersects(m.sidebarBox!, item), "sidebar does not overlap footer text").toBe(false);
      }
    });
  }

  test("WS-10 (e): note peek meets neither the floating sidebar nor the footer, and closing it moves nothing", async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 1415 });
    await seedFloating(page, true);
    await create(page, "WS10 peek");
    await expect(shell(page)).toHaveClass(/is-floating/);
    const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
    await editor.fill("Evidence here.");
    // Insert a footnote via the floating citation card (Enter manually -> Cite here -> Done).
    await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
    await expect(card(page)).toBeVisible();
    await card(page).getByRole("button", { name: "Enter manually", exact: true }).click();
    await page.keyboard.type("Charles Yu");
    await card(page).getByRole("button", { name: "Cite here", exact: true }).click();
    await expect(card(page)).toHaveAttribute("data-stage", "cited");
    await card(page).getByRole("button", { name: "Done", exact: true }).click();
    await expect(card(page)).toHaveCount(0);
    await expect(shell(page)).toHaveClass(/is-floating/);

    const before = await measureFloatingBand(page);
    const marker = editor.locator("[data-footnote-id]").first();
    await marker.hover();
    await page.waitForTimeout(400);
    const peek = page.locator(".note-peek");
    await expect(peek).toBeVisible();
    const peekBox = await peek.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    });

    expect(intersects(peekBox, before.sidebarBox!), "note peek does not meet floating sidebar").toBe(false);
    for (const item of before.footItems) {
      expect(intersects(peekBox, item), "note peek does not meet footer text").toBe(false);
    }

    // Move away so the peek closes and confirm nothing moved.
    await page.mouse.move(10, 10);
    await expect(peek).toHaveCount(0);
    const after = await measureFloatingBand(page);
    expect(Math.abs(after.footLeft - before.footLeft)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.bandLeft - before.bandLeft)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.sidebarBox!.right - before.sidebarBox!.right)).toBeLessThanOrEqual(1);
  });

  test("WS-10 shots: floating mode with working column at 2560, 1600 and 1240 (light and dark)", async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 2560, height: 1415 });
    await seedFloating(page, true);
    await create(page, "WS10 shots");
    for (const size of [
      { width: 2560, height: 1415 },
      { width: 1600, height: 900 },
      { width: 1240, height: 840 },
    ] as const) {
      await page.setViewportSize(size);
      await settle(page);
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.screenshot({ path: testInfo.outputPath(`ws10-floating-${size.width}x${size.height}-${scheme}.png`) });
      }
    }
  });
});
