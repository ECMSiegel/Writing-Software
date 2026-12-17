import { expect, test, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";

// SC-20: SC-21's load protocol (step 5) repeated in the real App, "Scroll through sections" on, 200 sections of 1,500
// words, 2560 x 1415, Page view at 100%. Needs a VITE_SC_TRIAL=1 build (it reads the window's own log,
// `window.__scWindow`, and holds the live set with its `force`) and SC_MEASURE=1; nothing here asserts a time: the
// numbers are printed and judged in notes/SC-20.md against baselines taken in the same run (mode off, and the mode held
// at one body). The pictures (SC_SHOTS=1, any build) are a separate run so that no timing run has them beside it.
const measuring = process.env.VITE_SC_TRIAL === "1" && process.env.SC_MEASURE === "1";
const shooting = process.env.SC_SHOTS === "1";
test.skip(!measuring && !shooting, "SC-20: needs VITE_SC_TRIAL=1 and SC_MEASURE=1 (numbers) or SC_SHOTS=1 (pictures)");
test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 2560, height: 1415 } });

const COUNT = 200;
const WORDS = 1500;
const WHEEL = 1000;
const CAP = 24;
const r1 = (n: number) => Math.round(n * 10) / 10;
function stats(xs: number[]) {
  if (!xs.length) return { n: 0 };
  const s = [...xs].sort((a, b) => a - b);
  const at = (q: number) => s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)];
  return { n: s.length, median: r1(at(0.5)), p95: r1(at(0.95)), max: r1(s[s.length - 1]), min: r1(s[0]) };
}
const report = (name: string, value: unknown) => console.log(`SC20 ${name} ${JSON.stringify(value)}`);

type Log = { commits: { at: number; live: string[] }[]; ready: Record<string, number>; mounts: { id: string; requested: number; ready?: number }[]; scrollWrites: number; force: string[] | null };
const windowLog = (page: Page) => page.evaluate(() => (window as unknown as { __scWindow: Log }).__scWindow);
// Read with page.evaluate, never a locator's evaluateAll: that loads Playwright's own script (about 0.33 MB) into the
// page's heap, which a heap snapshot showed in the mode's cases only (review of SC-20).
const liveCount = (page: Page) => page.evaluate(() => document.querySelectorAll(".section-slot .ProseMirror").length);

/** The JavaScript heap after GC (SC-21's measure and the limit's quantity). The page structure (DOM) is not in it: it
 *  sits in the embedder heap, read by `heapBoth`. */
async function heapMb(page: Page) {
  return (await heapBoth(page)).js;
}
async function heapBoth(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("HeapProfiler.collectGarbage");
  await cdp.send("HeapProfiler.collectGarbage");
  const usage = (await cdp.send("Runtime.getHeapUsage")) as { usedSize: number; embedderHeapUsedSize?: number };
  await cdp.detach();
  return { js: r1(usage.usedSize / 1048576), dom: r1((usage.embedderHeapUsedSize ?? 0) / 1048576) };
}

/** SC-3's fixture: section n is one paragraph `S<n> word0 .. word100 ...` of 1,500 words; Page view at 100%. */
async function seed(page: Page, scroll: boolean) {
  const words = Array.from({ length: WORDS }, (_, i) => `word${i % 101}`).join(" ");
  const ids = await seedSections(page, { count: COUNT, ...(scroll ? { scroll: true } : {}), blocks: (i) => [{ type: "paragraph", content: [{ type: "text", text: `S${i + 1} ${words}` }] }] });
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const proj = JSON.parse(localStorage.getItem(key)!);
    proj.pageLayout = { paper: "letter", margin: 96, ...(proj.pageLayout ?? {}), zoom: 100, mode: "pages" };
    localStorage.setItem(key, JSON.stringify(proj));
  });
  // One clock for both modes: when an editor whose label starts "Writing editor" first shows Section 1's text.
  await page.addInitScript(() => {
    const w = window as unknown as { __shown: number | null };
    w.__shown = null;
    const mo = new MutationObserver(() => {
      const ed = [...document.querySelectorAll('[aria-label^="Writing editor"]')].find((el) => (el.textContent ?? "").startsWith("S1 "));
      if (!ed) return;
      w.__shown = performance.now();
      mo.disconnect();
    });
    mo.observe(document, { childList: true, subtree: true, characterData: true });
  });
  return ids;
}

/** 1 warm-up + 5 reloads; the time Section 1's text shows and (in the mode) when the first and the 24th body were ready. */
async function reloads(page: Page, mode: boolean) {
  const shown: number[] = [];
  const first: number[] = [];
  const all: number[] = [];
  for (let i = 0; i < 6; i++) {
    await page.reload();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __shown: number | null }).__shown), { timeout: 60_000 }).not.toBeNull();
    if (mode) await expect.poll(async () => Object.keys((await windowLog(page)).ready).length, { timeout: 60_000 }).toBeGreaterThanOrEqual(CAP);
    if (i === 0) continue;
    shown.push(await page.evaluate(() => (window as unknown as { __shown: number }).__shown));
    if (mode) {
      const ready = Object.values((await windowLog(page)).ready).sort((a, b) => a - b);
      first.push(ready[0]);
      all.push(ready[CAP - 1]);
    }
  }
  return { shownS1: { ...stats(shown), raw: shown.map(r1) }, ...(mode ? { firstReady: { ...stats(first), raw: first.map(r1) }, allReady24: { ...stats(all), raw: all.map(r1) } } : {}) };
}

/** Puts the caret at the end of Section 1 through the editor (Tiptap keeps it on its element), then waits a frame. */
async function caretAtEndOfFirst(page: Page) {
  const editor = page.locator('[aria-label^="Writing editor"]').first();
  await editor.click({ position: { x: 40, y: 20 } });
  await page.evaluate(() => {
    const el = [...document.querySelectorAll('[aria-label^="Writing editor"]')].find((e) => (e.textContent ?? "").startsWith("S1 "))!;
    (el as unknown as { editor: { commands: { focus: (p: string) => boolean } } }).editor.commands.focus("end");
  });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await page.waitForTimeout(500);
}

/** Key to the next animation frame: 10 warm-up keys, then 50, 60 ms apart (SC-21's). Optionally checks after each key. */
async function keysToFrame(page: Page, each?: () => Promise<void>) {
  await page.evaluate(() => {
    const w = window as unknown as { __keys: number[] };
    w.__keys = [];
    window.addEventListener("keydown", (event) => {
      const t = event.timeStamp;
      requestAnimationFrame(() => w.__keys.push(performance.now() - t));
    }, true);
  });
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("x");
    await page.waitForTimeout(60);
    if (each && i >= 10) await each();
  }
  await page.waitForTimeout(200);
  const all = await page.evaluate(() => (window as unknown as { __keys: number[] }).__keys);
  return all.slice(10);
}

/** The keys reached the editor: Section 1's text ends with the 60 x's typed. */
async function keysLanded(page: Page) {
  const tail = await page.evaluate(() => [...document.querySelectorAll('[aria-label^="Writing editor"]')].find((e) => (e.textContent ?? "").startsWith("S1 "))!.textContent!.slice(-60));
  expect(tail, "every key reached Section 1's editor").toBe("x".repeat(60));
}

/** Sets the window's forced live set (trial build) and asks it to pick again. */
async function force(page: Page, ids: string[] | null) {
  await page.evaluate((f) => {
    (window as unknown as { __scWindow: Log }).__scWindow.force = f;
    document.querySelector(".writer-scroll")!.dispatchEvent(new Event("scroll"));
  }, ids);
}
const liveIds = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".section-scroll > .section-slot")]
  .filter((el) => el.querySelector(".ProseMirror")).map((el) => el.dataset.entry!));

/** Sections that have had a live body and have none now: parked in the keeper (it has no count limit). */
async function parkedNow(page: Page) {
  const live = new Set(await liveIds(page));
  return [...new Set((await windowLog(page)).commits.flatMap((c) => c.live))].filter((id) => !live.has(id)).length;
}

/** Mount times from the window's log: request (the commit's pick) to the body's hand-up; with the batch it came in. */
function mountStats(mounts: Log["mounts"]) {
  const done = mounts.filter((m) => m.ready !== undefined);
  const batchOf = (m: Log["mounts"][number]) => mounts.filter((o) => Math.abs(o.requested - m.requested) < 1).length;
  const spans = done.map((m) => m.ready! - m.requested);
  const over = done.filter((m) => m.ready! - m.requested > 33).map((m) => ({ id: m.id.slice(-3), ms: r1(m.ready! - m.requested), batch: batchOf(m) }));
  return { requested: mounts.length, ready: done.length, ...stats(spans), batches: stats(done.map(batchOf)), over33: over.length, over33List: over.slice(0, 30) };
}

const settle = (page: Page) => page.evaluate(() => new Promise<void>((done) => {
  const scroller = document.querySelector(".writer-scroll")!;
  let last = -1;
  let still = 0;
  const check = () => {
    still = scroller.scrollTop === last ? still + 1 : 0;
    last = scroller.scrollTop;
    if (still >= 3) done(); else requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
}));
/** The section at the top of the view and the scroll position. */
const reader = (page: Page) => page.evaluate(() => {
  const scroller = document.querySelector(".writer-scroll")!;
  const top = scroller.getBoundingClientRect().top;
  const slots = [...document.querySelectorAll<HTMLElement>(".section-scroll > .section-slot")];
  const slot = slots.find((s) => s.getBoundingClientRect().bottom > top + 1)!;
  return { id: slot.dataset.entry!, n: slots.indexOf(slot) + 1, into: Math.round(top - slot.getBoundingClientRect().top), scrollTop: scroller.scrollTop, max: scroller.scrollHeight - scroller.clientHeight };
});
const offsetOf = (page: Page, id: string) => page.evaluate((s) => {
  const scroller = document.querySelector(".writer-scroll")!;
  return document.querySelector(`.section-slot[data-entry="${s}"]`)!.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
}, id);

/** Frame gaps, long tasks and the window's mounts since the last call, then cleared. */
async function phase(page: Page) {
  const data = await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __long: number[]; __scWindow: Log };
    const out = { frames: [...w.__frames], long: [...w.__long], mounts: [...w.__scWindow.mounts], commits: [...w.__scWindow.commits] };
    w.__frames.length = 0;
    w.__long.length = 0;
    w.__scWindow.mounts.length = 0;
    return out;
  });
  const gaps = data.frames.slice(1).map((t, i) => t - data.frames[i]);
  const frame = 1000 / 60;
  const g = stats(gaps) as { median?: number; p95?: number; max?: number };
  return {
    mounts: mountStats(data.mounts),
    frames: { n: gaps.length, medianGapMs: g.median, p95GapMs: g.p95, maxGapMs: g.max, dropped: gaps.reduce((sum, x) => sum + Math.max(0, Math.round(x / frame) - 1), 0) },
    longTasks: { ...stats(data.long) },
  };
}

test("SC-20 1: today's writer (mode off), 200 x 1,500 words: open, keys, heap (same-session baseline)", async ({ page }) => {
  test.skip(!measuring, "numbers run only");
  test.setTimeout(600_000);
  await seed(page, false);
  const open = await reloads(page, false);
  await caretAtEndOfFirst(page);
  const keys = await keysToFrame(page);
  await keysLanded(page);
  const heap = await heapBoth(page);
  report("off", { open, keyToFrame: { ...stats(keys), raw: keys.map(r1) }, heapMb: heap.js, domMb: heap.dom });
});

test("SC-20 2: the mode held at one live body (Section 1): keys and heap (matched single-body baseline)", async ({ page }) => {
  test.skip(!measuring, "numbers run only");
  test.setTimeout(600_000);
  const ids = await seed(page, true);
  await page.reload();
  await expect.poll(async () => Object.keys((await windowLog(page)).ready).length, { timeout: 60_000 }).toBeGreaterThanOrEqual(CAP);
  await caretAtEndOfFirst(page);
  await force(page, [ids[0]]);
  await expect.poll(() => liveIds(page)).toEqual([ids[0]]);
  await page.waitForTimeout(500);
  const keys = await keysToFrame(page, async () => { expect(await liveCount(page)).toBe(1); });
  await keysLanded(page);
  report("single", { keyToFrame: { ...stats(keys), raw: keys.map(r1) }, heapMb: await heapMb(page), parked: await parkedNow(page) });
});

/** Opens the seeded project with the window held from its first pick (trial build) to `held`; none: mode off. */
async function openHeld(page: Page, ids: string[], held: string[] | null) {
  if (held) await page.addInitScript((f) => {
    (window as unknown as { __scWindow: Log }).__scWindow = { commits: [], ready: {}, mounts: [], scrollWrites: 0, force: f };
  }, held);
  await page.reload();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __shown: number | null }).__shown), { timeout: 60_000 }).not.toBeNull();
  if (held) await expect.poll(async () => (await liveIds(page)).join(","), { timeout: 30_000 }).toBe(ids.filter((id) => held.includes(id)).join(","));
  await page.waitForTimeout(1000);
}

// Heap at matched stages (review of SC-20): today's writer, the mode held at one body and the mode held at 24, each read
// after load, after the caret and after the same 60 keys, so no comparison mixes stages.
for (const variant of ["today", "one body", "24 held"] as const) {
  test(`SC-20 2b: heap at matched stages (load, caret, 60 keys): ${variant}`, async ({ page }) => {
    test.skip(!measuring, "numbers run only");
    test.setTimeout(600_000);
    const ids = await seed(page, variant !== "today");
    await openHeld(page, ids, variant === "today" ? null : variant === "one body" ? [ids[0]] : ids.slice(0, CAP));
    const loaded = await heapBoth(page);
    await caretAtEndOfFirst(page);
    const caret = await heapBoth(page);
    await keysToFrame(page);
    await keysLanded(page);
    const keyed = await heapBoth(page);
    report(`stages-${variant}`, { loaded, caret, keyed, live: await liveCount(page), ...(variant === "today" ? {} : { parked: await parkedNow(page) }) });
  });
}

// SC_SNAPSHOT=1 (trial build): two heap snapshots at the same stage (caret, 60 keys), today's writer and the mode held at
// one body, written to SC_SNAPSHOT_DIR for an offline comparison of constructor totals. Diagnostic only.
for (const variant of ["today", "one body"] as const) {
  test(`SC-20 snapshot: ${variant}, after the caret and 60 keys`, async ({ page }) => {
    test.skip(!(process.env.VITE_SC_TRIAL === "1" && process.env.SC_SNAPSHOT === "1"), "snapshot run only");
    test.setTimeout(600_000);
    const ids = await seed(page, variant !== "today");
    await openHeld(page, ids, variant === "today" ? null : [ids[0]]);
    await caretAtEndOfFirst(page);
    await keysToFrame(page);
    await keysLanded(page);
    const fs = await import("node:fs");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("HeapProfiler.collectGarbage");
    await cdp.send("HeapProfiler.collectGarbage");
    const chunks: string[] = [];
    cdp.on("HeapProfiler.addHeapSnapshotChunk", (e) => chunks.push(e.chunk));
    await cdp.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
    await cdp.detach();
    const file = `${process.env.SC_SNAPSHOT_DIR ?? test.info().outputDir}/sc20-${variant === "today" ? "today" : "one"}.heapsnapshot`;
    fs.writeFileSync(file, chunks.join(""));
    report(`snapshot-${variant}`, { file, heap: await heapBoth(page) });
  });
}

test("SC-20 3: natural window: open, 200 wheel steps down, the jump to Section 150 and 200 steps up", async ({ page }) => {
  test.skip(!measuring, "numbers run only");
  test.setTimeout(900_000);
  await seed(page, true);
  const open = await reloads(page, true);
  await page.waitForTimeout(1000);
  const restLive = await liveCount(page);
  // The last opening's fill mounts (the first commit's bodies carry no request stamp: the open rows cover them).
  const openMounts = mountStats((await windowLog(page)).mounts);
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __long: number[]; __scWindow: Log };
    w.__frames = [];
    w.__long = [];
    w.__scWindow.mounts.length = 0;
    const tick = (t: number) => { w.__frames.push(t); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => w.__long.push(e.duration))).observe({ type: "longtask" }); } catch { /* unsupported */ }
  });
  const commitsBefore = (await windowLog(page)).commits.length;
  const box = (await page.locator(".writer-scroll").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const drift: number[] = [];
  const occupancy: number[] = [];
  for (let i = 0; i < 200; i++) {
    const before = await reader(page);
    const offsetBefore = await offsetOf(page, before.id);
    await page.mouse.wheel(0, WHEEL);
    await settle(page);
    const after = await reader(page);
    const offsetAfter = await offsetOf(page, before.id);
    occupancy.push(await liveCount(page));
    if (before.scrollTop > 0 && after.scrollTop < after.max) drift.push(Math.abs(offsetBefore - offsetAfter - WHEEL));
  }
  const endedDown = await reader(page);
  const down = await phase(page);
  // The jump (SC-21 line 76): a scroll-position write to Section 150, as a scroll-bar drag does; the sections above it
  // were never seen, so their place-holders hold a one-sheet estimate.
  await page.evaluate(() => {
    const scroller = document.querySelector(".writer-scroll")!;
    const slot = document.querySelectorAll(".section-scroll > .section-slot")[149];
    scroller.scrollTop += slot.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  });
  await settle(page);
  await page.waitForTimeout(1500);
  const landed = await reader(page);
  const jump = await phase(page);
  const driftUp: number[] = [];
  const trace: string[] = [];
  for (let i = 0; i < 200; i++) {
    const before = await reader(page);
    const offsetBefore = await offsetOf(page, before.id);
    await page.mouse.wheel(0, -WHEEL);
    await settle(page);
    const after = await reader(page);
    const offsetAfter = await offsetOf(page, before.id);
    occupancy.push(await liveCount(page));
    if (before.scrollTop < before.max && after.scrollTop > 0) driftUp.push(Math.abs(offsetAfter - offsetBefore - WHEEL));
    if (i < 3 || i % 40 === 0 || i === 199) trace.push(`${i}:S${before.n}@${Math.round(before.scrollTop)}->S${after.n}@${Math.round(after.scrollTop)} moved=${Math.round(offsetAfter - offsetBefore)}`);
  }
  const endedUp = await reader(page);
  const up = await phase(page);
  const log = await windowLog(page);
  const commits = log.commits.slice(commitsBefore);
  const dd = (xs: number[]) => ({ ...stats(xs), over2px: xs.filter((d) => d > 2).length });
  report("natural", {
    open,
    openMounts,
    occupancyAtRest: restLive,
    occupancySettled: stats(occupancy),
    largestCommit: Math.max(...log.commits.map((c) => c.live.length)),
    commitsOver24: log.commits.filter((c) => c.live.length > CAP).length,
    commitsDuringWheel: commits.length,
    down: { ...down, anchorDrift: dd(drift), endedAt: endedDown.n },
    jumpTo150: { landedAt: landed.n, into: landed.into, ...jump },
    up: { ...up, anchorDrift: dd(driftUp), endedAt: endedUp.n, trace },
    scrollWrites: log.scrollWrites,
  });
});

test("SC-20 4: exactly 24 bodies held: typing, 20 mounts one at a time, 25 parks, heap", async ({ page }) => {
  test.skip(!measuring, "numbers run only");
  test.setTimeout(900_000);
  const ids = await seed(page, true);
  await page.reload();
  await expect.poll(async () => Object.keys((await windowLog(page)).ready).length, { timeout: 60_000 }).toBeGreaterThanOrEqual(CAP);
  await caretAtEndOfFirst(page);
  const held = (from: number, n: number) => ids.slice(from, from + n);
  await force(page, held(0, CAP));
  await expect.poll(async () => (await liveIds(page)).join(","), { timeout: 30_000 }).toBe(held(0, CAP).join(","));
  await page.waitForTimeout(500);
  const commitsBefore = (await windowLog(page)).commits.length;
  const keys = await keysToFrame(page, async () => { expect(await liveCount(page)).toBe(CAP); });
  await keysLanded(page);
  expect((await windowLog(page)).commits.length, "24 ready throughout: no change of the live set while typing").toBe(commitsBefore);
  const { js: heap24, dom: dom24 } = await heapBoth(page);
  const parkedAt24 = await parkedNow(page);
  // Requested mounts one at a time: the held window moves on by one section (Section 1, the caret's, stays).
  await page.waitForTimeout(600); // past the window's typing pause
  await page.evaluate(() => {
    const w = window as unknown as { __scWindow: Log; __lt: number[]; __laf: number[] };
    w.__scWindow.mounts.length = 0;
    w.__lt = [];
    w.__laf = [];
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => w.__lt.push(e.duration))).observe({ type: "longtask" }); } catch { /* unsupported */ }
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => w.__laf.push(e.duration))).observe({ type: "long-animation-frame" }); } catch { /* unsupported */ }
  });
  for (let k = 1; k <= 20; k++) {
    await force(page, [ids[0], ...held(k + 1, CAP - 1)]);
    const id = ids[k + CAP - 1];
    await expect.poll(async () => (await windowLog(page)).ready[id] !== undefined, { timeout: 30_000 }).toBe(true);
    await page.waitForTimeout(80);
  }
  const mounts = (await windowLog(page)).mounts;
  const slow = await page.evaluate(() => {
    const w = window as unknown as { __lt: number[]; __laf: number[] };
    return { longTasks: w.__lt.map((d) => Math.round(d)), longAnimationFrames: w.__laf.map((d) => Math.round(d)) };
  });
  // Parks: bodies that each get 20 typed characters (20 undo steps, as SC-21's typeInto) and then leave the live set,
  // the live count staying 24. Parked = sections that have been live and are not now (the keeper has no count limit).
  const parkedBefore = await parkedNow(page);
  const heapA = await heapMb(page);
  let parks = 0;
  let firstTyped = "";
  for (let round = 0; parks < 25; round++) {
    const live = await liveIds(page);
    const leaving = live.filter((id) => id !== ids[0]).slice(0, Math.min(CAP - 1, 25 - parks));
    for (const id of leaving) {
      await page.evaluate((s) => {
        const el = document.querySelector(`.section-slot[data-entry="${s}"] .ProseMirror`) as unknown as { editor: { state: { doc: { content: { size: number } }; tr: { insertText: (t: string, at: number) => { setTime: (n: number) => unknown } } }; view: { dispatch: (tr: unknown) => void } } };
        const ed = el.editor;
        for (let i = 0; i < 20; i++) ed.view.dispatch(ed.state.tr.insertText("x", ed.state.doc.content.size - 1).setTime(Date.now() + i * 1000));
      }, id);
    }
    if (!firstTyped) firstTyped = leaving[0];
    const staying = live.filter((id) => id !== ids[0] && !leaving.includes(id));
    const start = 100 + round * 30;
    await force(page, [ids[0], ...staying, ...held(start, CAP - 1 - staying.length)]);
    await expect.poll(async () => { const now = await liveIds(page); return leaving.every((id) => !now.includes(id)) && now.length === CAP; }, { timeout: 30_000 }).toBe(true);
    parks += leaving.length;
    await page.waitForTimeout(300);
  }
  expect(await liveIds(page)).toHaveLength(CAP);
  const parkedAfter = await parkedNow(page);
  const heapB = await heapMb(page);
  // Proof that parking happened: the first typed section comes back with its undo history (a new editor has none).
  const live = await liveIds(page);
  await force(page, [ids[0], firstTyped, ...live.filter((id) => id !== ids[0]).slice(0, CAP - 2)]);
  await expect.poll(async () => (await liveIds(page)).includes(firstTyped), { timeout: 30_000 }).toBe(true);
  const back = await page.evaluate((s) => {
    const ed = (document.querySelector(`.section-slot[data-entry="${s}"] .ProseMirror`) as unknown as { editor: { can: () => { undo: () => boolean }; getText: () => string } }).editor;
    return { canUndo: ed.can().undo(), endsWithTyped: ed.getText().endsWith("x".repeat(20)) };
  }, firstTyped);
  report("held24", {
    keyToFrame: { ...stats(keys), raw: keys.map(r1) },
    heapMbAt24: heap24,
    domMbAt24: dom24,
    parkedAt24,
    mountsOneAtATime: { ...mountStats(mounts), raw: mounts.filter((m) => m.ready !== undefined).map((m) => r1(m.ready! - m.requested)), ...slow },
    parkedMemory: { parkedBefore, parkedAfter, heapMbBefore: heapA, heapMbAfter: heapB, perParkMb: Math.round(((heapB - heapA) / 25) * 1000) / 1000, typedPerParked: 20 },
    returnedAfterPark: back,
  });
});

// Step 3 pictures (master Validation step 5): 3, 30 and 200 sections at 50, 100 and 150 %, light and dark, Page view and
// continuous, at a section boundary after a wheel scroll. "Is there exactly one quiet gap (continuous) or a fresh sheet
// (Page view) between the two sections, and nothing drawn twice?" Two contact sheets (one per view) follow.
test("SC-20 pictures: a section boundary after a wheel scroll at 3, 30 and 200 sections, three zooms, light and dark, both views", async ({ browser }, testInfo) => {
  test.skip(!shooting, "pictures run only");
  test.setTimeout(1_500_000);
  const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const words = (n: number, tag: string) => Array.from({ length: n }, (_, i) => `${tag}w${i}`).join(" ");
  const shots: { file: string; layout: string; count: number; zoom: number; scheme: string }[] = [];
  for (const count of [3, 30, 200]) {
    // The boundary: Section 1 | 2 (3 sections), 15 | 16 (30), 100 | 101 (200).
    const k = count === 3 ? 2 : count / 2 + 1;
    // A fresh context for each project size: the preview reopens the last project, so a second seed would not start.
    const context = await browser.newContext({ viewport: { width: 2560, height: 1415 } });
    const page = await context.newPage();
    const ids = await seedSections(page, { count, scroll: true, blocks: (i) => [p(`Section ${i + 1} begins. ${words(260, `s${i + 1}`)}`), p(`Section ${i + 1} ends here.`)] });
    for (const layout of ["pages", "continuous"] as const) {
      for (const zoom of [50, 100, 150]) {
        await page.evaluate(({ layout, zoom }) => {
          const key = Object.keys(localStorage).find((x) => x.startsWith("folio.preview.project."))!;
          const proj = JSON.parse(localStorage.getItem(key)!);
          proj.pageLayout = { paper: "letter", margin: 96, ...(proj.pageLayout ?? {}), zoom, mode: layout };
          localStorage.setItem(key, JSON.stringify(proj));
        }, { layout, zoom });
        await page.reload();
        await expect(page.getByRole("textbox", { name: /Writing editor/ }).first()).toBeVisible({ timeout: 60_000 });
        for (const scheme of ["light", "dark"] as const) {
          await page.emulateMedia({ colorScheme: scheme });
          // Section k-1 at the top of the view, then wheel steps until Section k's top is in the upper 60 % of the view.
          await page.evaluate((id) => {
            const scroller = document.querySelector(".writer-scroll")!;
            const slot = document.querySelector(`.section-slot[data-entry="${id}"]`)!;
            scroller.scrollTop += slot.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
          }, ids[k - 2]);
          await settle(page);
          await page.waitForTimeout(400);
          const box = (await page.locator(".writer-scroll").boundingBox())!;
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          for (let i = 0; i < 80; i++) {
            const top = await page.locator(`.section-slot[data-entry="${ids[k - 1]}"]`).evaluate((el) => {
              const s = document.querySelector(".writer-scroll")!.getBoundingClientRect();
              return (el.getBoundingClientRect().top - s.top) / s.height;
            });
            if (i > 0 && top < 0.6) break; // at least one wheel step
            await page.mouse.wheel(0, 120);
            await settle(page);
          }
          await page.waitForTimeout(400);
          const file = testInfo.outputPath(`boundary-${count}-${layout}-${zoom}-${scheme}.png`);
          await page.screenshot({ path: file });
          shots.push({ file, layout, count, zoom, scheme });
          // Nothing drawn twice: each section's opening and closing line exists once on the page.
          await expect(page.getByText(`Section ${k} begins.`, { exact: false })).toHaveCount(1);
          await expect(page.getByText(`Section ${k - 1} ends here.`, { exact: true })).toHaveCount(1);
        }
      }
    }
    await context.close();
  }
  const fs = await import("node:fs");
  const page = await browser.newPage();
  for (const layout of ["pages", "continuous"]) {
    const cells = shots.filter((s) => s.layout === layout).map((s) =>
      `<figure><img src="data:image/png;base64,${fs.readFileSync(s.file).toString("base64")}"><figcaption>${s.count} sections, ${s.zoom}%, ${s.scheme}</figcaption></figure>`).join("");
    await page.setViewportSize({ width: 1800, height: 1000 });
    await page.setContent(`<style>body{margin:0;background:#888;font:20px sans-serif}main{display:grid;grid-template-columns:repeat(2,880px);gap:12px;padding:12px}figure{margin:0}img{width:880px;display:block}</style><h1 style="margin:12px">${layout === "pages" ? "Page view" : "Continuous"}: rows 3, 30, 200 sections x 50/100/150 %, columns light | dark</h1><main>${cells}</main>`);
    await page.screenshot({ path: testInfo.outputPath(`contact-${layout}.png`), fullPage: true });
  }
  await page.close();
  console.log(`SC20 shots ${shots.length}`);
});
