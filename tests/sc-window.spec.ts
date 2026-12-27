import { test, expect, type Page } from "@playwright/test";
import { seedSections, settleView, watchWrites } from "./helpers/sectionScroll";
import { editorCaughtUp } from "./editor-sync";

// SC-8: in "Scroll through sections" only the sections near the view have a live editor: every section on screen and
// the caret's, then nearby ones up to LIVE_CAP = 24 (owner, 2026-12-16: more than 24 only while more are on screen);
// the rest are measured place-holders. The block at the top of the view stays put
// while sections above it mount, opening shows the sections in view first, and nothing is written by scrolling.

const CAP = 24;
type Layout = "pages" | "continuous";
const trialBuild = process.env.VITE_SC_TRIAL === "1";
const slots = (page: Page) => page.locator(".section-scroll > .section-slot");
const slot = (page: Page, id: string) => page.locator(`.section-slot[data-entry="${id}"]`);
const editorOf = (page: Page, n: number) => page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true });
const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const words = (n: number, tag: string) => Array.from({ length: n }, (_, i) => `${tag}w${i}`).join(" ");

/** Stores the page layout (view and zoom) and reloads; the mode stays as seeded. */
async function layoutAndReload(page: Page, layout: Layout, zoom = 100) {
  await page.evaluate(({ layout, zoom }) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const proj = JSON.parse(localStorage.getItem(key)!);
    proj.pageLayout = { paper: "letter", margin: 96, ...(proj.pageLayout ?? {}), zoom, mode: layout };
    localStorage.setItem(key, JSON.stringify(proj));
  }, { layout, zoom });
  await page.reload();
  await expect(page.getByRole("textbox", { name: /Writing editor/ }).first()).toBeVisible({ timeout: 60_000 });
}

/** Counts live editors on every DOM change into `window.__maxLive` (installed before navigation). */
async function watchLive(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __maxLive: number };
    w.__maxLive = 0;
    new MutationObserver(() => {
      w.__maxLive = Math.max(w.__maxLive, document.querySelectorAll(".section-slot .ProseMirror").length);
    }).observe(document, { childList: true, subtree: true });
  });
}
const maxLive = (page: Page) => page.evaluate(() => (window as unknown as { __maxLive: number }).__maxLive);
const liveCount = (page: Page) => page.locator(".section-slot .ProseMirror").count();

/** Every slot that intersects the scroller's view: its id, whether it holds an editor, its text and its box. */
async function inView(page: Page) {
  return page.evaluate(() => {
    const scroller = document.querySelector(".writer-scroll")!.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>(".section-scroll > .section-slot")]
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.bottom > scroller.top && r.top < scroller.bottom)
      .map(({ el, r }) => ({
        id: el.dataset.entry!,
        live: !!el.querySelector(".ProseMirror"),
        placeholder: !!el.querySelector(".section-placeholder"),
        text: el.querySelector(".ProseMirror")?.textContent ?? "",
        top: r.top - scroller.top,
        bottom: r.bottom - scroller.top,
      }));
  });
}

async function wheelOver(page: Page, dy: number) {
  const box = (await page.locator(".writer-scroll").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, dy);
}

for (const layout of ["pages", "continuous"] as const) {
  test.describe(layout === "pages" ? "Page view" : "continuous view", () => {
    test("at most 24 live editors when fewer are on screen, place-holders for the rest, the caret's section kept live, order and no blank in view", async ({ page }) => {
      test.setTimeout(240_000);
      await page.setViewportSize({ width: 2560, height: 1415 });
      await watchLive(page);
      const ids = await seedSections(page, { count: 60, scroll: true });
      await layoutAndReload(page, layout);
      await settleView(page);
      // The order of the slots is the manuscript's, each section once.
      expect(await slots(page).evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.entry))).toEqual(ids);
      expect(await liveCount(page)).toBeLessThanOrEqual(CAP);
      expect(await liveCount(page)).toBeGreaterThan(0);
      await expect(page.locator(".section-placeholder")).toHaveCount(60 - (await liveCount(page)));
      // The caret in Section 1, then all the way down and back up.
      await slot(page, ids[0]).getByText("Section 1 body text.").click();
      await expect(editorOf(page, 1)).toBeFocused();
      for (let i = 0; i < 400; i++) {
        await wheelOver(page, 1_200);
        if (i % 10 === 9) {
          await settleView(page);
          expect(await liveCount(page)).toBeLessThanOrEqual(CAP);
          const atEnd = await page.evaluate(() => {
            const s = document.querySelector(".writer-scroll")!;
            return s.scrollTop + s.clientHeight >= s.scrollHeight - 2;
          });
          if (atEnd) break;
        }
      }
      await settleView(page);
      // Far from Section 1, its editor (the caret's) is still there.
      await expect(editorOf(page, 1)).toHaveCount(1);
      // Every section in view at the end is a live editor holding its own text (no blank place-holder at rest).
      const end = await inView(page);
      expect(end.length).toBeGreaterThan(0);
      for (const s of end) {
        expect(s.live, `section ${s.id} in view is live`).toBe(true);
        expect(s.text).toBe(`Section ${ids.indexOf(s.id) + 1} body text.`);
      }
      expect(end.map((s) => s.id)).toContain(ids[59]);
      await expect(page.locator(".section-placeholder")).toHaveCount(60 - (await liveCount(page)));
      for (let i = 0; i < 400; i++) {
        await wheelOver(page, -1_200);
        if (i % 10 === 9) {
          await settleView(page);
          if (await page.evaluate(() => document.querySelector(".writer-scroll")!.scrollTop === 0)) break;
        }
      }
      await settleView(page);
      for (const s of await inView(page)) expect(s.live, `section ${s.id} in view is live`).toBe(true);
      expect(await maxLive(page), "with fewer than 24 on screen, never more than 24 live editors").toBeLessThanOrEqual(CAP);
      expect(await slots(page).evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.entry))).toEqual(ids);
    });

    test("the block at the top of the view stays within 2 px while sections above it mount (40 wheel steps up from Section 45)", async ({ page }) => {
      test.setTimeout(240_000);
      await page.setViewportSize({ width: 2560, height: 1415 });
      // Sections of one to six sheets, so a section's place-holder (one sheet, or the line estimate) is wrong.
      await seedSections(page, { count: 60, scroll: true, blocks: (i) => [p(`S${i + 1} ${words(300 + ((i * 7) % 6) * 450, `s${i + 1}`)}`)] });
      await layoutAndReload(page, layout);
      await settleView(page);
      // To Section 45 in one move: Sections 25 to 44 above it have never been seen (only 1 to 24 were live at the top).
      await page.evaluate(() => {
        const s = document.querySelector(".writer-scroll")!;
        const target = document.querySelectorAll<HTMLElement>(".section-scroll > .section-slot")[44];
        s.scrollTop += target.getBoundingClientRect().top - s.getBoundingClientRect().top;
      });
      await settleView(page);
      await page.waitForTimeout(500);
      await settleView(page);
      // Sections 33 to 44 mounted above Section 45 and grew from their estimates: Section 45's top stayed put.
      const jumpDrift = await slot(page, (await slots(page).nth(44).getAttribute("data-entry"))!).evaluate((el) =>
        el.getBoundingClientRect().top - document.querySelector(".writer-scroll")!.getBoundingClientRect().top);
      expect(Math.abs(jumpDrift)).toBeLessThanOrEqual(2);
      const drifts: number[] = [];
      let mountsDuring = 0;
      for (let step = 0; step < 40; step++) {
        const before = await page.evaluate(() => {
          const scroller = document.querySelector(".writer-scroll")!;
          const top = scroller.getBoundingClientRect().top;
          const blocks = [...document.querySelectorAll<HTMLElement>(".section-slot .ProseMirror > *")];
          const block = blocks.find((b) => b.getBoundingClientRect().bottom > top + 1)!;
          (window as unknown as { __reader: HTMLElement }).__reader = block;
          return { top: block.getBoundingClientRect().top - top, scrollTop: scroller.scrollTop, mounts: document.querySelectorAll(".section-slot .ProseMirror").length };
        });
        if (before.scrollTop < 1_200) break;
        const liveBefore = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".section-slot")].filter((s) => s.querySelector(".ProseMirror")).map((s) => s.dataset.entry));
        await wheelOver(page, -1_000);
        await settleView(page);
        const after = await page.evaluate(() => {
          const scroller = document.querySelector(".writer-scroll")!;
          const reader = (window as unknown as { __reader: HTMLElement }).__reader;
          return { top: reader.isConnected ? reader.getBoundingClientRect().top - scroller.getBoundingClientRect().top : NaN };
        });
        const liveAfter = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".section-slot")].filter((s) => s.querySelector(".ProseMirror")).map((s) => s.dataset.entry));
        mountsDuring += liveAfter.filter((id) => !liveBefore.includes(id)).length;
        drifts.push(Math.abs(after.top - before.top - 1_000));
      }
      expect(drifts.length).toBeGreaterThan(20);
      expect(mountsDuring, "sections above the reader mounted during the steps").toBeGreaterThan(0);
      expect(Math.max(...drifts)).toBeLessThanOrEqual(2);
    });
  });
}

test("an edited section keeps its measured height when it leaves the live set (Page view)", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  const ids = await seedSections(page, { count: 60, scroll: true, blocks: (i) => [p(`S${i + 1} ${words(i === 0 ? 1_400 : 100, `s${i + 1}`)}`)] });
  await layoutAndReload(page, "pages");
  await settleView(page);
  const heightOf = () => slot(page, ids[0]).evaluate((el) => el.getBoundingClientRect().height);
  // Type one letter in Section 1 (several sheets): its revision changes, its height does not.
  await editorOf(page, 1).click({ position: { x: 20, y: 10 } });
  await page.keyboard.press("ControlOrMeta+ArrowUp");
  await page.keyboard.type("Q");
  await expect(editorOf(page, 1)).toContainText("QS1 ");
  await page.waitForTimeout(1_500);
  const before = await heightOf();
  // The caret to Section 2, then down until Section 1 is a place-holder.
  await slot(page, ids[1]).locator(".ProseMirror").click();
  await expect(editorOf(page, 2)).toBeFocused();
  for (let i = 0; i < 200 && (await slot(page, ids[0]).locator(".section-placeholder").count()) === 0; i++) {
    await wheelOver(page, 1_500);
    if (i % 5 === 4) await settleView(page);
  }
  await settleView(page);
  await expect(slot(page, ids[0]).locator(".section-placeholder")).toHaveCount(1);
  const after = await heightOf();
  expect(Math.abs(after - before)).toBeLessThanOrEqual(1);
});

// SC-8b (owner, 2026-12-16): in the mode a short section has no minimum height (the single editor keeps its 43vh).
const shortText = (n: number) => ((n - 1) % 7 === 3 ? "" : `Line ${n}.`);
const shortBlocks = (i: number) => (i % 7 === 3 ? [{ type: "paragraph" }] : [p(`Line ${i + 1}.`)]);
const boxOf = (page: Page, id: string, inner = "") =>
  page.locator(`.section-slot[data-entry="${id}"] ${inner}`.trim()).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
  });

test("short sections: the ordinary gap after a one-line or empty section in continuous view, a full sheet each in Page view", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  const ids = await seedSections(page, { count: 6, scroll: true, blocks: shortBlocks });
  await layoutAndReload(page, "continuous");
  await settleView(page);
  // Section 2's line to Section 3's line, and the empty Section 4's line to Section 5's: the paper's foot and the gap.
  for (const [a, b] of [[2, 3], [4, 5]]) {
    const gap = (await boxOf(page, ids[b - 1], ".ProseMirror > *")).top - (await boxOf(page, ids[a - 1], ".ProseMirror > *")).bottom;
    expect(gap, `the gap after Section ${a}`).toBeLessThanOrEqual(80);
  }
  await layoutAndReload(page, "pages");
  await settleView(page);
  const sheet = (await page.locator(".page-sheet").first().boundingBox())!.height;
  for (const n of [2, 4, 5]) {
    const h = (await boxOf(page, ids[n - 1])).height;
    expect(h, `Section ${n} has its own sheet`).toBeGreaterThanOrEqual(sheet);
  }
});

for (const zoom of [100, 50]) {
  test(`short sections never seen: the place-holder is the drawn height and the top block stays within 2 px (continuous ${zoom}%)`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 2560, height: 1415 });
    const ids = await seedSections(page, { count: 120, scroll: true, blocks: shortBlocks });
    await layoutAndReload(page, "continuous", zoom);
    await settleView(page);
    // Section 101 (one line) and Section 102... none seen yet: their place-holders hold the estimate.
    const targets = [99, 100, 101, 102, 103, 104, 105, 106];
    const estimated: number[] = [];
    for (const i of targets) {
      await expect(slot(page, ids[i]).locator(".section-placeholder")).toHaveCount(1);
      estimated.push((await boxOf(page, ids[i])).height);
    }
    // Section 100 to the top of the view; the place-holders above and around it become editors.
    await page.evaluate((id) => {
      const s = document.querySelector<HTMLElement>(".writer-scroll")!;
      const el = document.querySelector(`.section-slot[data-entry="${id}"]`)!;
      s.scrollTop += el.getBoundingClientRect().top - s.getBoundingClientRect().top;
    }, ids[99]);
    const top0 = (await boxOf(page, ids[99])).top;
    await settleView(page);
    const drift = (await boxOf(page, ids[99])).top - top0;
    for (const [k, i] of targets.entries()) {
      await expect(slot(page, ids[i]).locator(".ProseMirror")).toHaveCount(1);
      const drawn = (await boxOf(page, ids[i])).height;
      expect(Math.abs(drawn - estimated[k]), `Section ${i + 1}: estimate and drawn height`).toBeLessThanOrEqual(1);
    }
    expect(Math.abs(drift)).toBeLessThanOrEqual(2);
  });
}

test("short sections: a click beside, below, between and after them puts the caret where a writer expects", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  const ids = await seedSections(page, { count: 3, scroll: true, blocks: (i) => (i === 1 ? [{ type: "paragraph" }] : [p(`Line ${i + 1}.`)]) });
  await layoutAndReload(page, "continuous");
  await settleView(page);
  const clickAt = async (what: string, x: number, y: number, n: number) => {
    await editorOf(page, 1).getByText("Line 1.").click();
    await expect(editorOf(page, 1)).toBeFocused();
    await page.mouse.click(x, y);
    await expect(editorOf(page, n), what).toBeFocused();
  };
  const line2 = await boxOf(page, ids[1], ".ProseMirror > *");
  const line3 = await boxOf(page, ids[2], ".ProseMirror > *");
  const slot2 = await boxOf(page, ids[1]);
  const slot3 = await boxOf(page, ids[2]);
  const scroller = (await page.locator(".writer-scroll").boundingBox())!;
  await clickAt("on the empty Section 2's line", line2.left + 40, (line2.top + line2.bottom) / 2, 2);
  await clickAt("beside Section 3's line", line3.right - 40, (line3.top + line3.bottom) / 2, 3);
  await clickAt("in Section 2's paper below its line", line2.left + 40, line2.bottom + 12, 2);
  await clickAt("between Section 2 and Section 3", line2.left + 40, (slot2.bottom + slot3.top) / 2, 2);
  const below = Math.min(slot3.bottom + 200, scroller.y + scroller.height - 20);
  expect(below, "there is blank space below the last section").toBeGreaterThan(slot3.bottom + 20);
  await clickAt("below the last section", line3.left + 40, below, 3);
  await page.keyboard.type("Z");
  await expect(editorOf(page, 3)).toHaveText("Line 3.Z");
});

test("mode off: the single editor's writing area keeps its 43vh minimum", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await seedSections(page, { count: 3, scroll: false, blocks: (i) => [p(`Line ${i + 1}.`)] });
  await layoutAndReload(page, "continuous");
  await expect(page.locator(".section-scroll")).toHaveCount(0);
  const min = await page.locator(".writing-surface.ProseMirror").first().evaluate((el) => parseFloat(getComputedStyle(el).minHeight));
  expect(Math.abs(min - 0.43 * 1415)).toBeLessThanOrEqual(1);
});

test("opening: the sections in view are ready first, typing at once loses nothing, the full live set follows with no scroll", async ({ page }) => {
  test.skip(!trialBuild, "reads the trial build's window log");
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  await watchWrites(page);
  const ids = await seedSections(page, { count: 60, scroll: true, blocks: (i) => [p(`S${i + 1} ${words(1_500, `s${i + 1}`)}`)] });
  await layoutAndReload(page, "pages");
  const first = editorOf(page, 1);
  // Type at once, before the rest of the live set has arrived.
  await first.click({ position: { x: 20, y: 10 } });
  // The key waits until the editor has read the click (WebKit lost Cmd+ArrowUp sent at once: "S1 ABC", SC-8b notes).
  await editorCaughtUp(first);
  await page.keyboard.press("ControlOrMeta+ArrowUp");
  await page.keyboard.type("ABC");
  await expect(page.getByRole("textbox", { name: /^Writing editor, Section \d+$/ })).toHaveCount(CAP, { timeout: 30_000 });
  await settleView(page);
  type Log = { commits: { at: number; live: string[] }[]; scrollWrites: number };
  const log = await page.evaluate(() => (window as unknown as { __scWindow: Log }).__scWindow);
  const firstCommit = log.commits[0];
  const view = await inView(page);
  const viewIds = view.map((s) => s.id);
  // The first commit holds the sections in view (and the caret's, Section 1, which is in view), not the full set.
  for (const id of viewIds) expect(firstCommit.live).toContain(id);
  expect(firstCommit.live.length).toBeLessThan(CAP);
  expect(log.commits.length).toBeGreaterThan(1);
  expect(log.commits[log.commits.length - 1].live.length).toBe(CAP);
  expect(log.scrollWrites, "nothing moved the place on screen").toBe(0);
  expect(await page.evaluate(() => document.querySelector(".writer-scroll")!.scrollTop)).toBe(0);
  await expect(first).toContainText("ABCS1 ");
  await expect.poll(() => page.evaluate((id) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return (JSON.parse(localStorage.getItem(key)!) as { entries: { id: string; text: string }[] }).entries.find((e) => e.id === id)!.text;
  }, ids[0])).toMatch(/^ABCS1 /);
  // SC-20's forced window (trial build only): exactly the ids given, plus the caret's section.
  const forced = ids.slice(29, 53);
  await page.evaluate((f) => {
    (window as unknown as { __scWindow: { force: string[] | null } }).__scWindow.force = f;
    document.querySelector(".writer-scroll")!.dispatchEvent(new Event("scroll"));
  }, forced);
  await expect.poll(async () => (await slots(page).evaluateAll((els) =>
    els.filter((el) => el.querySelector(".ProseMirror")).map((el) => (el as HTMLElement).dataset.entry))).join(","), { timeout: 30_000 })
    .toBe([ids[0], ...forced].join(","));
  await page.evaluate(() => { (window as unknown as { __scWindow: { force: string[] | null } }).__scWindow.force = null; });
  // The same opening with no typing (the fill waits while the writer types).
  await page.reload();
  await expect(page.getByRole("textbox", { name: /^Writing editor, Section \d+$/ })).toHaveCount(CAP, { timeout: 30_000 });
  await settleView(page);
  const quiet = await page.evaluate(() => (window as unknown as { __scWindow: Log }).__scWindow);
  expect(quiet.scrollWrites).toBe(0);
  // SC-8b (trace finding A): nothing has been typed, so the fill starts on the next frames, not after a 400 ms "typing" pause.
  const fillGap = quiet.commits[1].at - quiet.commits[0].at;
  // The false pause could only happen within 400 ms of the page's load (performance.now() counts from there); a
  // first commit later than that (WebKit on a loaded Mac: 1,299 ms) cannot show it, and its gap is mount time.
  if (quiet.commits[0].at < 400) expect(fillGap, "the fill waits for no key that was never pressed").toBeLessThan(300);
});

// SC-8b: the same case at the owner's window (2560 x 1415) at 50% and 100%, as well as SC-8's tall window.
for (const [w, h, zoom] of [[1240, 2400, 50], [2560, 1415, 50], [2560, 1415, 100]] as const) {
const size = w === 1240 ? "a tall window" : `${w} x ${h} at ${zoom}%`;
test(`dense: 300 one-line sections with empty ones between, ${zoom === 50 && w === 1240 ? "50% continuous, " : "continuous, "}${size}; every section in view is live, edges clickable`, async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: w, height: h });
  const ids = await seedSections(page, { count: 300, scroll: true, blocks: shortBlocks });
  await layoutAndReload(page, "continuous", zoom);
  await settleView(page);
  // The caret far away: in Section 1, then down into the middle.
  await editorOf(page, 1).click();
  const check = async (clickEdges: boolean) => {
    await settleView(page);
    const view = await inView(page);
    // Owner, 2026-12-16: every section on screen is live, past 24; nothing off screen beyond the caret's when 24 or more are.
    for (const s of view) {
      const n = ids.indexOf(s.id) + 1;
      expect(s.live, `Section ${n} in view is live`).toBe(true);
      expect(s.text).toBe(shortText(n));
    }
    const live = await liveCount(page);
    if (view.length + 1 >= CAP) expect(live, "on screen plus the caret's, no overscan").toBe(view.length + (view.some((s) => s.id === ids[0]) ? 0 : 1));
    else expect(live).toBeLessThanOrEqual(CAP);
    if (!clickEdges) return;
    // Both partly shown edges: a click on its line puts the caret in that section; every section keeps its text.
    const scroller = (await page.locator(".writer-scroll").boundingBox())!;
    // The first and the last section whose writing area is at least partly on screen (an edge section may show only
    // its paper's foot): a click on it puts the caret there.
    const shown: { n: number; x: number; y: number }[] = [];
    for (const s of view) {
      const area = (await slot(page, s.id).locator(".ProseMirror").boundingBox())!;
      const top = Math.max(area.y, scroller.y + 4);
      const bottom = Math.min(area.y + area.height, scroller.y + scroller.height - 4);
      if (bottom - top >= 4) shown.push({ n: ids.indexOf(s.id) + 1, x: area.x + 20, y: (top + bottom) / 2 });
    }
    for (const { n, x, y } of [shown[0], shown[shown.length - 1]]) {
      await page.mouse.click(x, y);
      await expect(editorOf(page, n)).toBeFocused();
    }
    for (const s of await inView(page)) expect(s.text).toBe(shortText(ids.indexOf(s.id) + 1));
  };
  for (let i = 0; i < 30; i++) await wheelOver(page, 600);
  await settleView(page);
  await check(false);
  await expect(editorOf(page, 1), "the caret's section, far away, is live").toHaveCount(1);
  await wheelOver(page, 9_000); // a fling
  await check(false);
  // SC-8b: a fling back up; count, every frame, how long a section in view stays a blank place-holder.
  await page.evaluate(() => {
    const w = window as unknown as { __blankRun: number; __blankMax: number; __sampling: boolean };
    w.__blankRun = 0; w.__blankMax = 0; w.__sampling = true;
    const scroller = document.querySelector(".writer-scroll")!;
    const tick = () => {
      const s = scroller.getBoundingClientRect();
      const blank = [...document.querySelectorAll(".section-scroll > .section-slot")].some((el) => {
        const r = el.getBoundingClientRect();
        return r.bottom > s.top && r.top < s.bottom && !!el.querySelector(".section-placeholder");
      });
      w.__blankRun = blank ? w.__blankRun + 1 : 0;
      w.__blankMax = Math.max(w.__blankMax, w.__blankRun);
      if (w.__sampling) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await wheelOver(page, -9_000);
  await check(false);
  const blankFrames = await page.evaluate(() => {
    const w = window as unknown as { __blankMax: number; __sampling: boolean };
    w.__sampling = false;
    return w.__blankMax;
  });
  expect(blankFrames, "sections coming into view open at once, not one a frame").toBeLessThanOrEqual(3);
  await expect(editorOf(page, 1), "the caret's section, far away, is live").toHaveCount(1);
  await check(true);
  // A smaller window: fewer on screen, the set falls back to 24 at once.
  await page.setViewportSize({ width: 1240, height: 840 });
  await settleView(page);
  expect(await liveCount(page), "back to 24 with fewer on screen").toBeLessThanOrEqual(CAP);
});
}

test("a section boundary after a wheel scroll, both views", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  const ids = await seedSections(page, { count: 8, scroll: true, blocks: (i) => [p(`Section ${i + 1} begins. ${words(260, `s${i + 1}`)}`), p(`Section ${i + 1} ends here.`)] });
  for (const layout of ["pages", "continuous"] as const) {
    for (const zoom of [50, 100]) {
      await layoutAndReload(page, layout, zoom);
      for (const [w, h] of [[2560, 1415], [850, 600]] as const) {
        await page.setViewportSize({ width: w, height: h });
        await page.evaluate(() => { document.querySelector(".writer-scroll")!.scrollTop = 0; });
        await settleView(page);
        // Wheel down from Section 1 until Section 2's top is in the middle third of the view.
        for (let i = 0; i < 80; i++) {
          const top = await slot(page, ids[1]).evaluate((el) => {
            const s = document.querySelector(".writer-scroll")!.getBoundingClientRect();
            return (el.getBoundingClientRect().top - s.top) / s.height;
          });
          if (i > 0 && top < 0.6) break; // at least one wheel step from Section 1
          await wheelOver(page, 120);
          await settleView(page);
        }
        // Nothing drawn twice: each section's opening line exists once on the page.
        await expect(page.getByText("Section 2 begins.", { exact: false })).toHaveCount(1);
        await expect(page.getByText("Section 1 ends here.", { exact: true })).toHaveCount(1);
      }
    }
  }
});
