import { test, expect, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";

// SC-8c: the sidebar's progress fill follows the scroll without redrawing the whole app. Before, every 0.001 of scroll
// progress set state in App, so App recounted words and redrew the sidebar, the toolbar and every live section.
// Proof: a fixed scroll counts App renders (React's own commit hook) and checks, frame by frame, that the active line's
// fill still equals the scroll position (so a count of zero cannot pass with the fill broken).
// Measured in Chromium at 2560 x 1415: 104 App renders per 100 steps of 40 px before (one per step, plus 4), 4 after.
// The 4 are the page counter ("page n of 9", App state), which changes once per page scrolled past; the ceiling is
// MAX_RENDERS.
const MAX_RENDERS = 10;

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
/** About 3,000 words in 60 paragraphs: a section many screens long. */
const longBlocks = (i: number) =>
  Array.from({ length: 60 }, (_, k) => p(`S${i + 1} paragraph ${k} ` + Array.from({ length: 50 }, (_, w) => `word${(w * 7 + k) % 31}`).join(" ")));

/** Counts the commits in which App itself rendered, through the hook React calls for its developer tools. */
async function countAppRenders(page: Page) {
  await page.addInitScript(() => {
    type Fiber = { type: unknown; flags: number; child: Fiber | null };
    const w = window as unknown as { __appRenders: number; __REACT_DEVTOOLS_GLOBAL_HOOK__?: unknown };
    w.__appRenders = 0;
    const renderers = new Map<number, unknown>();
    w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
      supportsFiber: true,
      isDisabled: false,
      renderers,
      inject(renderer: unknown) {
        renderers.set(renderers.size + 1, renderer);
        return renderers.size;
      },
      checkDCE() {},
      onScheduleFiberRoot() {},
      onCommitFiberUnmount() {},
      onPostCommitFiberRoot() {},
      onCommitFiberRoot(_id: number, root: { current: Fiber }) {
        // The first component under the root (inside StrictMode) is App; PerformedWork (1) = it rendered this commit.
        let f = root.current.child;
        while (f && typeof f.type !== "function") f = f.child;
        if (f && f.flags & 1) w.__appRenders++;
      },
    };
  });
}

const appRenders = (page: Page) => page.evaluate(() => (window as unknown as { __appRenders: number }).__appRenders);

type Sample = { top: number; expected: number; style: string; fill: number; row: string; viewed: string };

/** What the fill should show (computed in the page, apart from the app's code). "scroller": how far the whole scroller
 *  is scrolled. "section" (SC-11, the scrolling view): how far the top-third line is through the section under it (the
 *  last section at the very bottom), and that section's id. */
type Rule = "scroller" | "section";

/** Scrolls `scroller` down `step` px at a time, `steps` times; after each step waits two frames and reads the active
 *  manuscript line: its --spy-progress and its drawn fill (1 - the ::after remainder's scaleX). */
async function scrollAndSample(page: Page, scroller: string, step: number, steps: number, rule: Rule = "scroller"): Promise<Sample[]> {
  return page.evaluate(
    async ({ scroller, step, steps, rule }) => {
      const expectedFill = (el: HTMLElement) => {
        const max = el.scrollHeight - el.clientHeight;
        if (rule === "scroller") return { expected: max <= 0 ? 1 : Math.min(1, Math.max(0, el.scrollTop / max)), viewed: "" };
        const slots = Array.from(el.querySelectorAll<HTMLElement>(".section-scroll > .section-slot"));
        const base = el.getBoundingClientRect().top;
        const tops = slots.map((s) => s.getBoundingClientRect().top - base);
        const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 50;
        let index = 0;
        if (atBottom) index = tops.length - 1;
        else tops.forEach((t, k) => { if (t <= el.clientHeight / 3) index = k; });
        const next = index + 1 < tops.length ? tops[index + 1] : el.scrollHeight - el.scrollTop;
        const into = (el.clientHeight / 3 - tops[index]) / (next - tops[index]);
        return { expected: atBottom && index === tops.length - 1 ? 1 : Math.min(1, Math.max(0, into)), viewed: slots[index]?.dataset.entry ?? "" };
      };
      const el = document.querySelector<HTMLElement>(scroller)!;
      const frame = () => new Promise((r) => requestAnimationFrame(r));
      const out: Sample[] = [];
      for (let i = 0; i < steps; i++) {
        el.scrollTop += step;
        await frame();
        await frame();
        const line = document.querySelector<HTMLElement>('.sidebar-group[data-group="manuscript"] .spy-line[data-state="active"][data-progress]');
        const m = line ? /matrix\(([^)]+)\)/.exec(getComputedStyle(line, "::after").transform) : null;
        out.push({
          top: el.scrollTop,
          ...expectedFill(el),
          style: line?.style.getPropertyValue("--spy-progress") ?? "",
          fill: m ? 1 - Number(m[1].split(",")[0]) : Number.NaN,
          row: line?.dataset.rowId ?? "",
        });
      }
      return out;
    },
    { scroller, step, steps, rule },
  ) as Promise<Sample[]>;
}

/** The active line's fill now against the scroller's position now. */
const fillNow = (page: Page, scroller: string) =>
  page.evaluate((scroller) => {
    const el = document.querySelector<HTMLElement>(scroller)!;
    const line = document.querySelector<HTMLElement>('.sidebar-group[data-group="manuscript"] .spy-line[data-state="active"][data-progress]');
    const m = line ? /matrix\(([^)]+)\)/.exec(getComputedStyle(line, "::after").transform) : null;
    const max = el.scrollHeight - el.clientHeight;
    return { expected: max <= 0 ? 1 : Math.min(1, Math.max(0, el.scrollTop / max)), fill: m ? 1 - Number(m[1].split(",")[0]) : Number.NaN };
  }, scroller);

function expectFillFollows(samples: Sample[], label: string) {
  expect(samples.length, label).toBeGreaterThan(0);
  for (const [i, s] of samples.entries()) expect(Math.abs(s.fill - s.expected), `${label}: step ${i} at ${s.top}px`).toBeLessThanOrEqual(0.0015);
  // The fill really moved: from near the top to well down the section.
  expect(samples[samples.length - 1].fill - samples[0].fill, label).toBeGreaterThan(0.05);
}

const frames2 = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await countAppRenders(page);
});

test("(a) one-section writer: scrolling 4,000 px moves the fill without redrawing App", async ({ page }, testInfo) => {
  await seedSections(page, { count: 3, blocks: longBlocks });
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.research = {
      sources: [{ id: "src-1", kind: "book", title: "Coastal Methods", authors: ["Tunde Okafor"], year: "2019" }],
      notes: [],
      footnotes: [],
    };
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", p.id);
  });
  await page.reload();
  const scroller = ".writer-scroll";
  await page.locator(scroller).evaluate((el) => (el.scrollTop = 0));
  await page.mouse.move(1800, 700);
  await frames2(page);
  await expect(page.locator('.sidebar-group[data-group="manuscript"] .spy-line[data-state="active"][data-progress]')).toHaveCount(1);
  const before = await appRenders(page);
  const samples = await scrollAndSample(page, scroller, 40, 100);
  const renders = (await appRenders(page)) - before;
  await testInfo.attach("samples-writer.json", { body: JSON.stringify({ renders, samples }), contentType: "application/json" });
  console.log(`SC-8c writer: App renders over 4,000 px = ${renders}; fill ${samples[0].fill.toFixed(3)} -> ${samples[samples.length - 1].fill.toFixed(3)}`);
  expectFillFollows(samples, "writer");
  expect(renders, "App renders while scrolling 4,000 px in one section").toBeLessThanOrEqual(MAX_RENDERS);

  // An unrelated App render (Settings opens) keeps the fill where the scroll is: React does not put an old value back.
  const r0 = await appRenders(page);
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  expect(await appRenders(page), "the counter sees App render").toBeGreaterThan(r0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
  await frames2(page);
  let now = await fillNow(page, scroller);
  expect(Math.abs(now.fill - now.expected), "after an App render").toBeLessThanOrEqual(0.0015);

  // The rail is drawn again by the sidebar alone (Manuscript hidden and shown): the new line shows today's position,
  // not the one App last passed down. A short move that no App render follows (no page counter change) comes first.
  await page.locator(scroller).evaluate((el) => (el.scrollTop += 1500));
  await frames2(page);
  let quiet = false;
  for (let i = 0; i < 6 && !quiet; i++) {
    const r = await appRenders(page);
    await page.locator(scroller).evaluate((el) => (el.scrollTop += 120));
    await frames2(page);
    quiet = (await appRenders(page)) === r;
  }
  expect(quiet, "a 120 px move with no App render").toBe(true);
  const r1 = await appRenders(page);
  await page.getByRole("button", { name: "Hide Manuscript" }).click();
  await expect(page.locator('.sidebar-group[data-group="manuscript"] .spy-line')).toHaveCount(0);
  await page.getByRole("button", { name: "Show Manuscript" }).click();
  await frames2(page);
  now = await fillNow(page, scroller);
  expect(await appRenders(page), "hiding and showing Manuscript is the sidebar's own").toBe(r1);
  expect(Math.abs(now.fill - now.expected), "after the rail is drawn again").toBeLessThanOrEqual(0.0015);

  // Bibliography and back, after another short move: nothing in Manuscript is lit on Bibliography, and back in the
  // writer the fill shows the editor's place again.
  await page.locator(scroller).evaluate((el) => (el.scrollTop += 120));
  await frames2(page);
  await page.getByRole("complementary", { name: "Project sidebar" }).getByRole("button", { name: "Bibliography", exact: true }).click();
  await expect(page.locator(".bibliography-page")).toBeVisible();
  await expect(page.locator('.sidebar-group[data-group="manuscript"] .spy-line[data-state="active"]')).toHaveCount(0);
  await page.locator('.group-title[data-row-id="manuscript"]').click();
  await expect(page.locator(".bibliography-page")).toHaveCount(0);
  await expect(page.locator(scroller)).toBeVisible();
  await frames2(page);
  now = await fillNow(page, scroller);
  expect(Math.abs(now.fill - now.expected), "back from Bibliography").toBeLessThanOrEqual(0.0015);
});

test("(b) scrolling view: scrolling 4,000 px inside one section does not redraw App", async ({ page }, testInfo) => {
  await seedSections(page, { count: 4, scroll: true, blocks: longBlocks });
  const scroller = ".writer-scroll";
  await page.locator(scroller).evaluate((el) => (el.scrollTop = 0));
  await page.mouse.move(1800, 700);
  // Opening names the caret's section until the reader scrolls (SC-11b, SC-15); the scrolling below is the script's own.
  await page.mouse.wheel(0, 2);
  // Let the opening fill in before counting.
  await expect(page.locator(".section-slot .ProseMirror")).toHaveCount(4, { timeout: 60_000 });
  await page.waitForTimeout(800);
  await frames2(page);
  const before = await appRenders(page);
  const samples = await scrollAndSample(page, scroller, 40, 100, "section");
  const renders = (await appRenders(page)) - before;
  await testInfo.attach("samples-scrolling.json", { body: JSON.stringify({ renders, samples }), contentType: "application/json" });
  console.log(`SC-8c scrolling view: App renders over 4,000 px = ${renders}; fill ${samples[0].fill.toFixed(3)} -> ${samples[samples.length - 1].fill.toFixed(3)}`);
  // SC-11 (P11): in this view the fill is the progress through the viewed section (the one under the top third), on
  // that section's own line, frame by frame.
  for (const [i, s] of samples.entries()) {
    expect(s.row, `scrolling: step ${i} lights the viewed section's line`).toBe(s.viewed);
    expect(Math.abs(s.fill - s.expected), `scrolling: step ${i}`).toBeLessThanOrEqual(0.0015);
  }
  expect(samples[samples.length - 1].fill - samples[0].fill).toBeGreaterThan(0.05);
  expect(renders, "App renders while scrolling 4,000 px inside Section 1").toBeLessThanOrEqual(MAX_RENDERS);

  // Across the boundary: once Section 2's top passes the top-third line its line is lit and fills from its own start.
  await page.locator(scroller).evaluate((el) => {
    const two = el.querySelectorAll<HTMLElement>(".section-scroll > .section-slot")[1];
    el.scrollTop += two.getBoundingClientRect().top - el.getBoundingClientRect().top - el.clientHeight / 3 + 200;
  });
  const across = await scrollAndSample(page, scroller, 40, 10, "section");
  for (const [i, s] of across.entries()) {
    expect(s.viewed, `across: step ${i}`).toMatch(/000000000002$/);
    expect(s.row, `across: step ${i} lights Section 2's line`).toBe(s.viewed);
    expect(Math.abs(s.fill - s.expected), `across: step ${i}`).toBeLessThanOrEqual(0.0015);
    expect(s.fill, `across: step ${i} starts near Section 2's start`).toBeLessThan(0.2);
  }
});

test("(c) split panes: the fill follows the focused pane only", async ({ page }) => {
  await seedSections(page, { count: 3, blocks: longBlocks });
  await page.locator('.sidebar-group[data-group="manuscript"] .entry-row .entry-main').filter({ hasText: /^Section 2/ }).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(page.locator('.split-pane[data-side="right"]')).toHaveAttribute("data-focused", "");
  await page.mouse.move(1800, 700);
  const right = '.split-pane[data-side="right"] .writer-scroll';
  const left = '.split-pane[data-side="left"] .writer-scroll';
  await page.locator(right).evaluate((el) => (el.scrollTop = 0));
  await page.locator(left).evaluate((el) => (el.scrollTop = 0));
  await frames2(page);
  const before = await appRenders(page);
  const samples = await scrollAndSample(page, right, 40, 60);
  expect((await appRenders(page)) - before, "App renders while scrolling the focused pane").toBeLessThanOrEqual(MAX_RENDERS);
  expectFillFollows(samples, "focused pane");
  // Scrolling the other pane leaves the fill alone.
  const held = (await fillNow(page, right)).fill;
  await page.locator(left).evaluate((el) => (el.scrollTop = 900));
  await frames2(page);
  expect(Math.abs((await fillNow(page, right)).fill - held)).toBeLessThanOrEqual(0.0015);
  // Focus moves left: the fill shows the left pane's position.
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).click({ position: { x: 40, y: 40 } });
  await expect(page.locator('.split-pane[data-side="left"]')).toHaveAttribute("data-focused", "");
  await frames2(page);
  const now = await fillNow(page, left);
  expect(Math.abs(now.fill - now.expected)).toBeLessThanOrEqual(0.0015);
});
