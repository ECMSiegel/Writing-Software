import { expect, test, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";
import { caretAtEnd, force, liveIds, openTrial, sections, trialLog, trialOff, type TrialInput } from "./helpers/scTrial";

// SC-21 step 5: the load protocol (SC-20 repeats it). 200 sections of 1,500 words at 2560 x 1415, Chromium. Every
// time is taken in the page on the page's clock; raw samples are printed; nothing here asserts a time. Today's app
// and the trial's single-body baseline run in the same session as the 24-body cases, so ratios compare like with like.
test.skip(trialOff || process.env.SC_MEASURE !== "1", "SC-21 load: needs a VITE_SC_TRIAL=1 build and SC_MEASURE=1");
test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 2560, height: 1415 } });

const COUNT = 200;
// One wheel step: 1,000 px, so 200 steps cross about 35 sections of 1,500 words and the 24-body window moves on.
const WHEEL = 1000;
const WORDS = 1500;
const r1 = (n: number) => Math.round(n * 10) / 10;
function stats(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  const at = (q: number) => s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)];
  return { n: s.length, median: r1(at(0.5)), p95: r1(at(0.95)), max: r1(s[s.length - 1]), min: r1(s[0]) };
}
const report = (name: string, value: unknown) => console.log(`SC21-LOAD ${name} ${JSON.stringify(value)}`);

async function heapMb(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("HeapProfiler.collectGarbage");
  await cdp.send("HeapProfiler.collectGarbage");
  const usage = (await cdp.send("Runtime.getHeapUsage")) as { usedSize: number };
  await cdp.detach();
  return r1(usage.usedSize / 1048576);
}

/** Key to the next animation frame: 10 warm-up keys, then 50, 60 ms apart. Optionally checks a condition after each key. */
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

const trialInput = (extra: Partial<TrialInput> = {}): TrialInput => ({ sections: sections(COUNT, WORDS), cap: 24, layout: "pages", ...extra });
const held = (from: number, n: number) => Array.from({ length: n }, (_, i) => `s${from + i}`);
const times = (page: Page) => page.evaluate(() => (window as unknown as { __scTrial?: { times: { firstReady?: number; allReady?: number } } }).__scTrial?.times ?? {});

async function trialReloads(page: Page, input: TrialInput) {
  await openTrial(page, input);
  const first: number[] = [];
  const all: number[] = [];
  for (let i = 0; i < 6; i++) {
    await page.reload();
    await expect.poll(async () => (await times(page)).allReady, { timeout: 60_000 }).toBeDefined();
    const t = await times(page);
    if (i > 0) { first.push(t.firstReady!); all.push(t.allReady!); }
  }
  return { firstReady: { ...stats(first), raw: first.map(r1) }, allReady: { ...stats(all), raw: all.map(r1) } };
}

test("SC-21 load 1: today's app, 200 x 1,500 words (same-session baseline)", async ({ page }) => {
  test.setTimeout(600_000);
  const words = Array.from({ length: WORDS }, (_, i) => `word${i % 101}`).join(" ");
  await seedSections(page, { count: COUNT, blocks: (i) => [{ type: "paragraph", content: [{ type: "text", text: `S${i + 1} ${words}` }] }] });
  await page.addInitScript(() => {
    const w = window as unknown as { __shown: number | null };
    w.__shown = null;
    const mo = new MutationObserver(() => {
      if (!(document.querySelector('[aria-label="Writing editor"]')?.textContent ?? "").includes("S1 ")) return;
      w.__shown = performance.now();
      mo.disconnect();
    });
    mo.observe(document, { childList: true, subtree: true, characterData: true });
  });
  const reload: number[] = [];
  for (let i = 0; i < 6; i++) {
    await page.reload();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __shown: number | null }).__shown), { timeout: 60_000 }).not.toBeNull();
    if (i > 0) reload.push(await page.evaluate(() => (window as unknown as { __shown: number }).__shown));
  }
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await page.keyboard.press("Meta+ArrowDown");
  const keys = await keysToFrame(page);
  report("app", { reloadToFirstText: { ...stats(reload), raw: reload.map(r1) }, keyToFrame: { ...stats(keys), raw: keys.map(r1) }, heapMb: await heapMb(page) });
});

test("SC-21 load 2: the trial with one body (matched single-editor baseline)", async ({ page }) => {
  test.setTimeout(600_000);
  const reloads = await trialReloads(page, trialInput({ force: ["s1"] }));
  await caretAtEnd(page, "s1");
  const keys = await keysToFrame(page);
  report("single", { ...reloads, keyToFrame: { ...stats(keys), raw: keys.map(r1) }, heapMb: await heapMb(page) });
});

test("SC-21 load 3: natural window, 200 wheel steps (occupancy, mounts, frames, anchor drift)", async ({ page }) => {
  test.setTimeout(600_000);
  // SC_ANCHOR_MODE=no-live: the same run without the live-set correction (SC-21b compares the jump's churn).
  const reloads = await trialReloads(page, trialInput({ anchorMode: process.env.SC_ANCHOR_MODE === "no-live" ? "no-live" : undefined }));
  const restLive = (await liveIds(page)).length;
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __long: number[]; __scTrial: { mounts: unknown[] } };
    w.__frames = [];
    w.__long = [];
    w.__scTrial.mounts.length = 0;
    const tick = (t: number) => { w.__frames.push(t); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => w.__long.push(e.duration))).observe({ type: "longtask" }); } catch { /* unsupported */ }
  });
  const box = (await page.locator(".writer-scroll").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const drift: number[] = [];
  const moved: number[] = [];
  const occupancy: number[] = [];
  const read = () => page.evaluate(() => {
    const scroller = document.querySelector(".writer-scroll")!;
    const top = scroller.getBoundingClientRect().top;
    const slots = [...document.querySelectorAll<HTMLElement>(".section-slot")];
    const reader = slots.find((s) => s.getBoundingClientRect().bottom > top + 1)!;
    return { id: reader.dataset.entry!, scrollTop: scroller.scrollTop, max: scroller.scrollHeight - scroller.clientHeight };
  });
  const offsetOf = (id: string) => page.evaluate((s) => {
    const scroller = document.querySelector(".writer-scroll")!;
    return document.querySelector(`.section-slot[data-entry="${s}"]`)!.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  }, id);
  const settle = () => page.evaluate(() => new Promise<void>((done) => {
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
  for (let i = 0; i < 200; i++) {
    const before = await read();
    const offsetBefore = await offsetOf(before.id);
    await page.mouse.wheel(0, WHEEL);
    await settle();
    const after = await read();
    const offsetAfter = await offsetOf(before.id);
    occupancy.push((await liveIds(page)).length);
    if (before.scrollTop > 0 && after.scrollTop < after.max) {
      moved.push(offsetBefore - offsetAfter);
      drift.push(Math.abs(offsetBefore - offsetAfter - WHEEL));
    }
  }
  // Each phase's frames, long tasks and mounts, then cleared for the next phase.
  const phase = async () => {
    const data = await page.evaluate(() => {
      const w = window as unknown as { __frames: number[]; __long: number[]; __scTrial: { mounts: { requestToReady: number; mountToReady: number; readyToFrame?: number; readyToSecondFrame?: number }[] } };
      const out = { frames: [...w.__frames], long: [...w.__long], mounts: [...w.__scTrial.mounts] };
      w.__frames.length = 0;
      w.__long.length = 0;
      w.__scTrial.mounts.length = 0;
      return out;
    });
    const gaps = data.frames.slice(1).map((t, i) => t - data.frames[i]);
    const frame = 1000 / 60;
    return {
      mounts: {
        n: data.mounts.length,
        requestToReady: stats(data.mounts.map((m) => m.requestToReady)),
        mountToReady: stats(data.mounts.map((m) => m.mountToReady)),
        readyToFrame: stats(data.mounts.map((m) => m.readyToFrame ?? 0)),
        readyToSecondFrame: stats(data.mounts.map((m) => m.readyToSecondFrame ?? 0)),
      },
      frames: { n: gaps.length, medianGapMs: stats(gaps).median, p95GapMs: stats(gaps).p95, maxGapMs: stats(gaps).max, dropped: gaps.reduce((sum, g) => sum + Math.max(0, Math.round(g / frame) - 1), 0) },
      longTasks: { n: data.long.length, ...(data.long.length ? stats(data.long) : {}) },
    };
  };
  const down = await phase();
  // Upward: jump to Section 150 (sections above it never seen, so their placeholders hold a one-sheet estimate),
  // then 200 steps up. Bodies mounting above the reader change height there: the anchor correction has work to do.
  await page.evaluate(() => {
    const scroller = document.querySelector(".writer-scroll")!;
    const slot = document.querySelector('.section-slot[data-entry="s150"]')!;
    scroller.scrollTop += slot.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  });
  await expect.poll(async () => (await trialLog(page)).includes("ready:s150:1"), { timeout: 30_000 }).toBe(true);
  await settle();
  await page.waitForTimeout(1500);
  const landed = await read();
  const landedInto = -(await offsetOf(landed.id));
  const jump = await phase();
  const driftUp: number[] = [];
  const traceUp: string[] = [];
  let endedAt = "";
  for (let i = 0; i < 200; i++) {
    const before = await read();
    const offsetBefore = await offsetOf(before.id);
    await page.mouse.wheel(0, -WHEEL);
    await settle();
    const after = await read();
    const offsetAfter = await offsetOf(before.id);
    if (before.scrollTop < before.max && after.scrollTop > 0) driftUp.push(Math.abs(offsetAfter - offsetBefore - WHEEL));
    if (i < 3 || i % 40 === 0 || i === 199) traceUp.push(`${i}:${before.id}@${Math.round(before.scrollTop)}->${after.id}@${Math.round(after.scrollTop)} moved=${Math.round(offsetAfter - offsetBefore)}`);
    endedAt = after.id;
  }
  const up = await phase();
  const log = await trialLog(page);
  report("natural", {
    ...reloads,
    occupancyAtRest: restLive,
    occupancyDuringWheel: stats(occupancy),
    down: { ...down, anchorDrift: { ...stats(drift), over2px: drift.filter((d) => d > 2).length, movedMedian: stats(moved).median } },
    jumpTo150: { landed: landed.id, into: Math.round(landedInto), ...jump },
    upFrom150: { ...up, anchorDrift: { ...stats(driftUp), over2px: driftUp.filter((d) => d > 2).length }, endedAt, trace: traceUp },
    unmounts: log.filter((l) => l.startsWith("unmount:")).length,
  });
});

for (const tick of ["shared", "local"] as const) {
  test(`SC-21 load 4 (${tick} tick): exactly 24 bodies held, typing, mounts one at a time, parked memory`, async ({ page }) => {
    test.setTimeout(600_000);
    await openTrial(page, trialInput({ tick, force: held(1, 24) }));
    expect(await liveIds(page)).toHaveLength(24);
    await caretAtEnd(page, "s12");
    const mountsBefore = (await trialLog(page)).filter((l) => /^(un)?mount:/.test(l)).length;
    const keys = await keysToFrame(page, async () => {
      expect(await liveIds(page)).toHaveLength(24);
    });
    const log = await trialLog(page);
    expect(log.filter((l) => /^(un)?mount:/.test(l)).length, "24 ready throughout: no mount or unmount while typing").toBe(mountsBefore);
    const heap24 = await heapMb(page);
    if (tick === "local") {
      report(`held-${tick}`, { keyToFrame: { ...stats(keys), raw: keys.map(r1) }, heapMbAt24: heap24 });
      return;
    }
    // Requested mounts one at a time: the held window moves on by one section (the caret's body stays).
    await force(page, ["s12", ...held(13, 23)]);
    await expect.poll(async () => (await trialLog(page)).includes("ready:s35:1")).toBe(true);
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      const w = window as unknown as { __scTrial: { mounts: unknown[] }; __lt: number[]; __laf: number[] };
      w.__scTrial.mounts.length = 0;
      w.__lt = [];
      w.__laf = [];
      try { new PerformanceObserver((l) => l.getEntries().forEach((e) => w.__lt.push(e.duration))).observe({ type: "longtask" }); } catch { /* unsupported */ }
      try { new PerformanceObserver((l) => l.getEntries().forEach((e) => w.__laf.push(e.duration))).observe({ type: "long-animation-frame" }); } catch { /* unsupported */ }
    });
    for (let k = 1; k <= 20; k++) {
      await force(page, ["s12", ...held(13 + k, 23)]);
      await expect.poll(async () => (await trialLog(page)).includes(`ready:s${35 + k}:1`)).toBe(true);
      await page.waitForTimeout(80);
    }
    const mounts = await page.evaluate(() => (window as unknown as { __scTrial: { mounts: { requestToReady: number; mountToReady: number; readyToFrame?: number; readyToSecondFrame?: number }[] } }).__scTrial.mounts);
    const slow = await page.evaluate(() => {
      const w = window as unknown as { __lt: number[]; __laf: number[] };
      return { longTasks: w.__lt.map((d) => Math.round(d)), longAnimationFrames: w.__laf.map((d) => Math.round(d)) };
    });
    // Parked memory: 24 live (s12 + s34..s56 now), 31 parked so far without typed history; measure, then park 25
    // more that each hold 20 typed characters, with the live count the same.
    const parkedBefore = await page.evaluate(() => (window as unknown as { __scTrial: { parked: () => number } }).__scTrial.parked());
    const heapA = await heapMb(page);
    let parks = 0;
    for (let round = 0; parks < 25; round++) {
      const live = await liveIds(page);
      const leaving = live.filter((id) => id !== "s12").slice(0, Math.min(23, 25 - parks));
      for (const id of leaving) await page.evaluate((s) => (window as unknown as { __scTrial: { typeInto: (id: string, n: number) => boolean } }).__scTrial.typeInto(s, 20), id);
      const staying = live.filter((id) => id !== "s12" && !leaving.includes(id));
      const start = 100 + round * 30;
      await force(page, ["s12", ...staying, ...held(start, 23 - staying.length)]);
      for (const id of leaving) await expect.poll(async () => (await trialLog(page)).some((l) => l.startsWith(`unmount:${id}:`))).toBe(true);
      parks += leaving.length;
      await page.waitForTimeout(200);
    }
    expect(await liveIds(page)).toHaveLength(24);
    const parkedAfter = await page.evaluate(() => (window as unknown as { __scTrial: { parked: () => number } }).__scTrial.parked());
    const heapB = await heapMb(page);
    report(`held-${tick}`, {
      keyToFrame: { ...stats(keys), raw: keys.map(r1) },
      heapMbAt24: heap24,
      mountsOneAtATime: {
        n: mounts.length,
        requestToReady: { ...stats(mounts.map((m) => m.requestToReady)), raw: mounts.map((m) => r1(m.requestToReady)) },
        mountToReady: stats(mounts.map((m) => m.mountToReady)),
        readyToFrame: stats(mounts.map((m) => m.readyToFrame ?? 0)),
        readyToSecondFrame: { ...stats(mounts.map((m) => m.readyToSecondFrame ?? 0)), raw: mounts.map((m) => r1(m.readyToSecondFrame ?? 0)) },
        ...slow,
      },
      parkedMemory: { parkedBefore, parkedAfter, heapMbBefore: heapA, heapMbAfter: heapB, perParkMb: Math.round(((heapB - heapA) / 25) * 1000) / 1000, typedPerParked: 20 },
    });
  });
}

// SC-21b (1): why the view left Section 150 after a jump. One jump from the top per variant: "sc21" is SC-21's
// harness (a new anchor on the scroll event its own correction caused), the default keeps the anchor on those
// events, "no-live" also drops the correction in the live-set layout effect; prints where the reader ends and the first scroll events and corrections after the jump.
for (const mode of ["sc21", undefined, "no-live"] as const) {
  test(`SC-21b jump diagnosis: anchorMode=${mode ?? "fixed"}`, async ({ page }) => {
    test.setTimeout(300_000);
    await openTrial(page, trialInput({ anchorMode: mode }));
    await page.evaluate(() => { (window as unknown as { __scTrial: { scrollLog: string[] } }).__scTrial.scrollLog.length = 0; });
    await jumpTo(page, "s150");
    const after = await readerAt(page);
    const lines = await page.evaluate(() => (window as unknown as { __scTrial: { scrollLog: string[] } }).__scTrial.scrollLog.slice(0, 40));
    const mounts = (await trialLog(page)).filter((l) => l.startsWith("mount:")).length;
    report(`jump-${mode ?? "fixed"}`, { reader: after, mounts, scrollLog: lines });
  });
}

async function jumpTo(page: Page, id: string) {
  await page.evaluate((target) => {
    const scroller = document.querySelector(".writer-scroll")!;
    const slot = document.querySelector(`.section-slot[data-entry="${target}"]`)!;
    scroller.scrollTop += slot.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  }, id);
  await expect.poll(async () => (await trialLog(page)).includes(`ready:${id}:1`), { timeout: 30_000 }).toBe(true);
  await page.waitForTimeout(1500);
}

/** The section at the top of the view, how far its top is above the view's top, and the scroll position. */
function readerAt(page: Page) {
  return page.evaluate(() => {
    const scroller = document.querySelector(".writer-scroll")!;
    const top = scroller.getBoundingClientRect().top;
    const slot = [...document.querySelectorAll<HTMLElement>(".section-slot")].find((s) => s.getBoundingClientRect().bottom > top + 1)!;
    return { id: slot.dataset.entry!, into: Math.round(top - slot.getBoundingClientRect().top), scrollTop: Math.round(scroller.scrollTop) };
  });
}

// SC-21b (2): parked memory with long histories. 1,500-word sections, a held window of 24 far away (s171..s194).
// Each profile takes 10 sections never opened before: hold them (their editors are made), give each its history,
// send them away (parked), and compare the heap after GC with the heap before they were opened. Per section =
// difference / 10: editor + document + history while parked. "none" is the same with no edit (editor and document
// only), so a profile's history alone is its figure minus "none". The editor keeps at most 100 undo steps
// (StarterKit's UndoRedo default; extensions.ts does not change it), so 200 and 1,000 steps show the ceiling.
test("SC-21b parked memory with long histories (heap only)", async ({ page }) => {
  test.setTimeout(900_000);
  const away = held(171, 24);
  await openTrial(page, trialInput({ force: away }));
  type Profile = { name: string; steps?: number; paste?: number };
  const profiles: Profile[] = [
    { name: "none" },
    { name: "20 steps", steps: 20 },
    { name: "200 steps", steps: 200 },
    { name: "1,000 steps", steps: 1000 },
    { name: "one paste of 5,000 words", paste: 5000 },
    { name: "100 pastes of 50 words", paste: 50, steps: 100 },
  ];
  const results: Record<string, unknown> = {};
  let next = 20;
  for (const profile of profiles) {
    const group = held(next, 10);
    next += 10;
    const before = await heapMb(page);
    await force(page, [...away.slice(0, 14), ...group]);
    await expect.poll(async () => { const log = await trialLog(page); return group.every((id) => log.includes(`ready:${id}:1`)); }, { timeout: 60_000 }).toBe(true);
    for (const id of group) {
      await page.evaluate(({ id, p }) => {
        const t = (window as unknown as { __scTrial: { typeInto: (id: string, n: number) => boolean; pasteInto: (id: string, w: number) => boolean } }).__scTrial;
        if (p.paste && p.steps) {
          // Separate pastes a second apart: separate undo steps.
          const now = Date.now;
          for (let i = 0; i < p.steps; i++) { Date.now = () => now() + i * 1000; t.pasteInto(id, p.paste); }
          Date.now = now;
        } else if (p.paste) t.pasteInto(id, p.paste);
        else if (p.steps) t.typeInto(id, p.steps);
      }, { id, p: profile });
    }
    const depth = await page.evaluate((id) => (window as unknown as { __scTrial: { undoDepth: (id: string) => number } }).__scTrial.undoDepth(id), group[0]);
    await force(page, away);
    await expect.poll(async () => { const log = await trialLog(page); return group.every((id) => log.includes(`unmount:${id}:1`)); }, { timeout: 60_000 }).toBe(true);
    await page.waitForTimeout(300);
    const after = await heapMb(page);
    results[profile.name] = { heapBefore: before, heapAfter: after, perSectionMb: Math.round(((after - before) / 10) * 1000) / 1000, undoDepth: depth };
  }
  const resumed = await page.evaluate(() => (window as unknown as { __scTrial: { log: string[] } }).__scTrial.log.filter((l) => l.startsWith("create:s") && !l.endsWith(":1")).length);
  report("parked-long", { results, parked: await page.evaluate(() => (window as unknown as { __scTrial: { parked: () => number } }).__scTrial.parked()), refusedOrRecreated: resumed });
});
