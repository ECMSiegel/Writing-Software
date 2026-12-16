import { loadavg } from "node:os";
import { expect, test, type Page } from "@playwright/test";
import { seedSections, watchWrites, writeKind } from "./helpers/sectionScroll";

// SC-3 step 4. Every time is taken inside the page on the page's clock (no Playwright
// round trip inside a measured span). The raw samples are printed with their median,
// 95th percentile and slowest; no timing is asserted.

type SwitchRecord = {
  want: string;
  eventTs: number;
  domAt: number | null;
  frameAt: number | null;
  newNode: boolean | null;
};
type KeyRecord = { eventTs: number; frameAt: number };
type Probe = {
  reloadShownAt: number | null;
  arm: string | null;
  switches: SwitchRecord[];
  keys: KeyRecord[] | null;
  longTasks: { start: number; dur: number }[];
  longFrames: { start: number; dur: number; blocking: number }[];
};

const r1 = (n: number) => Math.round(n * 10) / 10;
function stats(values: number[]) {
  const s = [...values].sort((a, b) => a - b);
  const at = (q: number) => s[Math.min(s.length - 1, Math.floor(s.length * q))];
  return s.length
    ? { n: s.length, median: r1(at(0.5)), p95: r1(at(0.95)), min: r1(s[0]), max: r1(s[s.length - 1]) }
    : { n: 0 };
}

const probe = (page: Page) => page.evaluate(() => (window as unknown as { __sc: Probe }).__sc);

async function heap(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("HeapProfiler.enable");
  await cdp.send("HeapProfiler.collectGarbage");
  const usage = (await cdp.send("Runtime.getHeapUsage")) as { usedSize: number };
  await cdp.detach();
  const coarse = await page.evaluate(
    () => (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null,
  );
  const mb = (b: number) => Math.round((b / (1024 * 1024)) * 100) / 100;
  return { afterGcMb: mb(usage.usedSize), performanceMemoryMb: coarse === null ? null : mb(coarse) };
}

/** The in-page probe, installed before every later load. */
function installProbe(page: Page) {
  return page.addInitScript(() => {
    const w = window as unknown as { __sc: Probe };
    const sc: Probe = { reloadShownAt: null, arm: null, switches: [], keys: null, longTasks: [], longFrames: [] };
    w.__sc = sc;
    const editorNode = () => document.querySelector('[aria-label="Writing editor"]');
    const has = (text: string) => (editorNode()?.textContent ?? "").includes(text);

    // Reload: navigation start (time 0) to the first section's text in the editor.
    const load = new MutationObserver(() => {
      if (!has("S1 ")) return;
      sc.reloadShownAt = performance.now();
      load.disconnect();
    });
    load.observe(document, { childList: true, subtree: true, characterData: true });

    // Main-thread work: long tasks and long animation frames (both 50 ms and over).
    for (const type of ["longtask", "long-animation-frame"]) {
      try {
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            if (type === "longtask") sc.longTasks.push({ start: e.startTime, dur: e.duration });
            else
              sc.longFrames.push({
                start: e.startTime,
                dur: e.duration,
                blocking: (e as unknown as { blockingDuration?: number }).blockingDuration ?? -1,
              });
          }
        }).observe({ type, buffered: true });
      } catch {
        /* type not supported */
      }
    }

    // Switch: the click on the armed sidebar row to that section's text in the editor
    // (a MutationObserver on the document, since the pane is replaced), then the next frame.
    document.addEventListener(
      "click",
      (ev) => {
        const want = sc.arm;
        if (!want || !(ev.target as Element | null)?.closest?.(".entry-main[data-row-id]")) return;
        sc.arm = null;
        const before = editorNode();
        const rec: SwitchRecord = { want, eventTs: ev.timeStamp, domAt: null, frameAt: null, newNode: null };
        sc.switches.push(rec);
        const mo = new MutationObserver(() => {
          if (!has(want)) return;
          mo.disconnect();
          rec.domAt = performance.now();
          rec.newNode = editorNode() !== before;
          requestAnimationFrame(() => {
            rec.frameAt = performance.now();
          });
        });
        mo.observe(document, { childList: true, subtree: true, characterData: true });
      },
      true,
    );

    // Typing: key press to the next animation frame ("next-frame proxy": the frame
    // callback runs before paint).
    window.addEventListener(
      "keydown",
      (ev) => {
        const keys = sc.keys;
        if (!keys) return;
        const eventTs = ev.timeStamp;
        requestAnimationFrame(() => keys.push({ eventTs, frameAt: performance.now() }));
      },
      true,
    );
  });
}

/**
 * Opens each target section from the sidebar in turn; the first is a warm-up. For each of the
 * others: click to the section's text in the page, click to the next frame, and the long tasks and
 * long animation frames that start between this click and the next one (the last gets 1.5 s).
 */
async function measureSwitches(page: Page, ids: string[], targets: number[]) {
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  for (const n of targets) {
    await page.evaluate((want) => {
      (window as unknown as { __sc: Probe }).__sc.arm = want;
    }, `S${n} `);
    await page.locator(`.entry-main[data-row-id="${ids[n - 1]}"]`).click();
    await expect(editor).toContainText(`S${n} `, { timeout: 60_000 });
    await expect
      .poll(async () => (await probe(page)).switches.at(-1)?.frameAt ?? null, { timeout: 30_000 })
      .not.toBeNull();
    await page.waitForTimeout(1000);
  }
  await page.waitForTimeout(1000);
  const sc = await probe(page);
  const all = sc.switches;
  const measured = all.slice(1);
  expect(measured.map((s) => s.want)).toEqual(targets.slice(1).map((n) => `S${n} `));
  const windowOf = (s: SwitchRecord) => {
    const next = all[all.indexOf(s) + 1];
    return [s.eventTs - 1, next ? next.eventTs : s.eventTs + 1500] as const;
  };
  const inWindow = <T extends { start: number }>(list: T[], s: SwitchRecord) => {
    const [from, to] = windowOf(s);
    return list.filter((e) => e.start >= from && e.start < to);
  };
  const domMs = measured.map((s) => s.domAt! - s.eventTs);
  const frameMs = measured.map((s) => s.frameAt! - s.eventTs);
  const longestTaskMs = measured.map((s) => Math.max(0, ...inWindow(sc.longTasks, s).map((e) => e.dur)));
  const longTaskTotalMs = measured.map((s) => inWindow(sc.longTasks, s).reduce((a, e) => a + e.dur, 0));
  const longestFrameMs = measured.map((s) => Math.max(0, ...inWindow(sc.longFrames, s).map((e) => e.dur)));
  return {
    clickToTextInDomMs: { ...stats(domMs), raw: domMs.map(r1) },
    clickToNextFrameMs: { ...stats(frameMs), raw: frameMs.map(r1) },
    longestTaskMs: { ...stats(longestTaskMs), raw: longestTaskMs.map(r1) },
    longTaskTotalMs: { ...stats(longTaskTotalMs), raw: longTaskTotalMs.map(r1) },
    longestAnimationFrameMs: { ...stats(longestFrameMs), raw: longestFrameMs.map(r1) },
    // Every long task and long frame per switch: [start after the click, duration] in ms.
    longTasksAfterClick: measured.map((s) => inWindow(sc.longTasks, s).map((e) => [r1(e.start - s.eventTs), r1(e.dur)])),
    longFramesAfterClick: measured.map((s) => inWindow(sc.longFrames, s).map((e) => [r1(e.start - s.eventTs), r1(e.dur)])),
    editorNodeReplaced: measured.map((s) => s.newNode),
  };
}

test("SC-3: measures 200 x 1,500-word sections in today's app", async ({ page }) => {
  test.skip(process.env.SC_MEASURE !== "1", "SC_MEASURE=1 only");
  test.setTimeout(600_000);

  await page.setViewportSize({ width: 2560, height: 1415 });
  const words = Array.from({ length: 1500 }, (_, i) => `word${i % 101}`).join(" ");
  await watchWrites(page);
  const ids = await seedSections(page, {
    count: 200,
    blocks: (i) => [{ type: "paragraph", content: [{ type: "text", text: `S${i + 1} ${words}` }] }],
  });
  const consoleErrors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text().slice(0, 200));
  });

  // The probe, installed before every load from here on.
  await installProbe(page);

  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  const saved = page.locator(".save-status.saved");

  // 1. Reload to the editor shown with the first section's text: 1 warm-up + 5.
  const reloadMs: number[] = [];
  for (let i = 0; i < 6; i++) {
    await page.reload();
    await expect(editor).toContainText("S1 ", { timeout: 120_000 });
    await expect.poll(async () => (await probe(page)).reloadShownAt, { timeout: 30_000 }).not.toBeNull();
    if (i > 0) reloadMs.push((await probe(page)).reloadShownAt!);
    await expect(saved).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(1000);
  }
  const heapAfterLoad = await heap(page);

  // 2. Open another section from the sidebar (the pane and its one editor mount):
  //    1 warm-up (Section 5) + 12 (Sections 10, 20 ... 120).
  const openSection = await measureSwitches(page, ids, [5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120]);

  // 3. Typing 50 characters (after 10 warm-up keys) with 60 ms between keys.
  await editor.click();
  await page.evaluate(() => {
    (window as unknown as { __sc: Probe }).__sc.keys = [];
  });
  await page.keyboard.type("bbbbbbbbbb", { delay: 60 });
  await page.waitForTimeout(1500);
  const saveStateAfterWarmUpKeys = await page.locator(".save-status").getAttribute("class");
  const typeMark = await page.evaluate(() => {
    (window as unknown as { __sc: Probe }).__sc.keys = [];
    return performance.now();
  });
  await page.keyboard.type("a".repeat(50), { delay: 60 });
  await expect.poll(async () => (await probe(page)).keys?.length ?? 0, { timeout: 30_000 }).toBe(50);
  await page.waitForTimeout(3000);
  const afterTyping = await probe(page);
  const keys = afterTyping.keys!;
  const writes = await page.evaluate(
    (m) => ((window as unknown as { __writes: { key: string; at: number }[] }).__writes ?? []).filter((w) => w.at > m),
    typeMark,
  );
  const saveWrites = writes.filter((w) => writeKind(w.key) !== "ui");
  const frameMs = keys.map((k) => k.frameAt - k.eventTs);
  // A key whose frame span holds a project or journal write (the preview's whole-project save).
  const hitBySave = keys.map((k) => saveWrites.some((w) => w.at >= k.eventTs && w.at <= k.frameAt));
  const saveState = await page.locator(".save-status").getAttribute("class");
  const heapAfterTyping = await heap(page);

  const result = {
    loadavg: loadavg().map((n) => Math.round(n * 100) / 100),
    reloadToEditorWithTextMs: { ...stats(reloadMs), raw: reloadMs.map(r1) },
    openSection,
    nextFrameProxyMs: {
      all: { ...stats(frameMs), raw: frameMs.map(r1) },
      withoutSaveSpans: stats(frameMs.filter((_, i) => !hitBySave[i])),
      keysWithSaveInSpan: hitBySave.filter(Boolean).length,
    },
    writesWhileTyping: {
      project: writes.filter((w) => writeKind(w.key) === "project").length,
      journal: writes.filter((w) => writeKind(w.key) === "journal").length,
      ui: writes.filter((w) => writeKind(w.key) === "ui").length,
    },
    saveStatusAfterWarmUpKeys: saveStateAfterWarmUpKeys,
    saveStatusAfterTyping: saveState,
    heap: { afterLoad: heapAfterLoad, afterTyping: heapAfterTyping },
    consoleErrors,
  };
  console.log(`SC3-E2E ${JSON.stringify(result)}`);
  expect(keys).toHaveLength(50);
});

// Control: the same section mount in a 3-section project, to tell project scale from the mount itself.
test("SC-3: control, opening a section in a 3-section project", async ({ page }) => {
  test.skip(process.env.SC_MEASURE !== "1", "SC_MEASURE=1 only");
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  const words = Array.from({ length: 1500 }, (_, i) => `word${i % 101}`).join(" ");
  const ids = await seedSections(page, {
    count: 3,
    blocks: (i) => [{ type: "paragraph", content: [{ type: "text", text: `S${i + 1} ${words}` }] }],
  });
  await installProbe(page);
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toContainText("S1 ", { timeout: 60_000 });
  await page.waitForTimeout(1000);
  // 1 warm-up + 12, alternating between Sections 2 and 3.
  const openSection = await measureSwitches(page, ids, [2, 3, 2, 3, 2, 3, 2, 3, 2, 3, 2, 3, 2]);
  console.log(`SC3-E2E-CONTROL ${JSON.stringify({ loadavg: loadavg().map((n) => Math.round(n * 100) / 100), openSection })}`);
});
