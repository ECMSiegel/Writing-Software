import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// SC-2 trial (no app code): a 900 px scroller of 200 blocks drawn at an estimated height; on every scroll event the
// blocks within one view-height of the view take their "real" height (0.5x to 3x, fixed seed). Modes:
//   a: native anchoring only (overflow-anchor: auto);
//   b: overflow-anchor: none, plus one correction per animation frame with src/editor/scrollAnchor.ts's formula
//      (anchor picked just before the swap; anchorCorrection = newTop - viewTop - offset, viewTop read when applied);
//   n: overflow-anchor: none and no correction (what the card's fail-first expects to jump).
// The same page is saved as anchor-harness.html for the owner to try in Safari on the trackpad (hand-test line 2).
function buildHarnessHtml(): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>SC-2 scroll anchor harness</title>
<style>
  body { margin: 0; font-family: system-ui, sans-serif; }
  #controls { padding: 8px 12px; border-bottom: 1px solid #ccc; display: flex; gap: 12px; align-items: center; }
  #scroller { height: 900px; overflow-y: auto; border: 1px solid #999; }
  .block { box-sizing: border-box; border-bottom: 1px solid #e5e5e5; padding: 8px 16px; }
  .block.real { background: #f4f8ff; }
</style>
</head>
<body>
  <div id="controls">
    <label>Mode
      <select id="mode">
        <option value="a">a: native anchoring (overflow-anchor: auto)</option>
        <option value="b">b: anchoring off, one correction per frame</option>
        <option value="n">n: anchoring off, no correction</option>
      </select>
    </label>
    <label>Start at block
      <select id="start"><option value="0">0</option><option value="150">150 (then scroll up)</option></select>
    </label>
    <button id="reset" type="button">Reset</button>
  </div>
  <div id="scroller" tabindex="0"></div>
  <script>
    const EST = 240;
    const COUNT = 200;
    // Fixed-seed PRNG (mulberry32): real heights 0.5x to 3x the estimate.
    const realHeights = (() => {
      let a = 0x12345678;
      const out = [];
      for (let i = 0; i < COUNT; i++) {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        out.push(Math.round(EST * (0.5 + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2.5)));
      }
      return out;
    })();
    const scroller = document.getElementById("scroller");
    let mode = "a";
    let pending = null;

    // The first block whose bottom is below viewTop, with offset = top - viewTop (pickAnchor in scrollAnchor.ts).
    function pickAnchor(viewTop) {
      for (const el of scroller.children) {
        if (el.offsetTop + el.offsetHeight > viewTop) return { id: el.dataset.id, offset: el.offsetTop - viewTop };
      }
      return null;
    }
    const byId = (id) => scroller.querySelector('[data-id="' + id + '"]');
    // anchorCorrection in scrollAnchor.ts: the scroll change that puts the anchor back.
    const anchorCorrection = (anchor, newTop, viewTop) => newTop - viewTop - anchor.offset;

    function swapNearby(viewTop) {
      const lo = viewTop - scroller.clientHeight;
      const hi = viewTop + 2 * scroller.clientHeight;
      let changed = false;
      for (let i = 0; i < scroller.children.length; i++) {
        const el = scroller.children[i];
        if (el.dataset.swapped === "1") continue;
        const top = el.offsetTop;
        if (top + el.offsetHeight >= lo && top <= hi) {
          el.dataset.swapped = "1";
          el.style.height = realHeights[i] + "px";
          el.classList.add("real");
          changed = true;
        }
      }
      return changed;
    }

    function setup(nextMode, startBlock) {
      mode = nextMode;
      pending = null;
      scroller.style.overflowAnchor = mode === "a" ? "auto" : "none";
      scroller.innerHTML = "";
      for (let i = 0; i < COUNT; i++) {
        const div = document.createElement("div");
        div.className = "block";
        div.dataset.id = "b" + i;
        div.style.height = EST + "px";
        div.textContent = "Block " + i;
        scroller.appendChild(div);
      }
      // The jump: straight to the start block, its neighbourhood measured at once.
      scroller.scrollTop = startBlock * EST;
      swapNearby(scroller.scrollTop);
    }

    scroller.addEventListener("scroll", () => {
      const viewTop = scroller.scrollTop;
      const anchor = mode === "b" && !pending ? pickAnchor(viewTop) : null;
      if (!swapNearby(viewTop) || !anchor) return;
      pending = anchor;
      requestAnimationFrame(() => {
        const a = pending;
        pending = null;
        const el = a && byId(a.id);
        if (!el) return;
        const correction = anchorCorrection(a, el.offsetTop, scroller.scrollTop);
        if (Math.abs(correction) > 0.5) scroller.scrollTop += correction;
      });
    });

    window.__sc2 = {
      setup,
      // The block the reader is looking at, and where it is.
      ref() { const a = pickAnchor(scroller.scrollTop); const el = byId(a.id); return { id: a.id, top: el.offsetTop, scrollTop: scroller.scrollTop }; },
      at(id) { return { top: byId(id).offsetTop, scrollTop: scroller.scrollTop }; },
      max() { return scroller.scrollHeight - scroller.clientHeight; },
    };
    const reset = () => setup(document.getElementById("mode").value, Number(document.getElementById("start").value));
    document.getElementById("mode").addEventListener("change", reset);
    document.getElementById("start").addEventListener("change", reset);
    document.getElementById("reset").addEventListener("click", reset);
    setup("a", 0);
  </script>
</body>
</html>`;
}

type Sc2 = {
  setup(mode: string, start: number): void;
  ref(): { id: string; top: number; scrollTop: number };
  at(id: string): { top: number; scrollTop: number };
  max(): number;
};
// Inside page.evaluate only what is written there exists, so each call reads window.__sc2 itself.

/** Waits until the scroller has not moved for three frames (a key's smooth scroll included). */
async function settle(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        const scroller = document.getElementById("scroller")!;
        let last = scroller.scrollTop;
        let still = 0;
        let frames = 0;
        const tick = () => {
          frames++;
          still = scroller.scrollTop === last ? still + 1 : 0;
          last = scroller.scrollTop;
          if (still >= 3 || frames > 240) done();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
}

type Step = { input: "wheel" | "key"; contentShift: number; scrolled: number; atEdge: boolean };

/** One case: 40 wheel steps of 60 px, then 5 PageDown or PageUp presses; per step, how the reader's block moved. */
async function runCase(page: Page, mode: "a" | "b" | "n", start: number, dir: 1 | -1): Promise<Step[]> {
  await page.evaluate(([m, s]) => (window as unknown as { __sc2: Sc2 }).__sc2.setup(m as string, s as number), [mode, start] as const);
  await settle(page);
  const box = (await page.locator("#scroller").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const steps: Step[] = [];
  const one = async (input: Step["input"], act: () => Promise<void>) => {
    const before = await page.evaluate(() => (window as unknown as { __sc2: Sc2 }).__sc2.ref());
    await act();
    await settle(page);
    const after = await page.evaluate((id) => (window as unknown as { __sc2: Sc2 }).__sc2.at(id), before.id);
    const max = await page.evaluate(() => (window as unknown as { __sc2: Sc2 }).__sc2.max());
    steps.push({
      input,
      contentShift: after.top - before.top,
      scrolled: after.scrollTop - before.scrollTop,
      atEdge: after.scrollTop <= 0 || after.scrollTop >= max - 1,
    });
  };
  for (let i = 0; i < 40; i++) await one("wheel", () => page.mouse.wheel(0, dir * 60));
  await page.locator("#scroller").focus();
  for (let i = 0; i < 5; i++) await one("key", () => page.keyboard.press(dir > 0 ? "PageDown" : "PageUp"));
  return steps;
}

/**
 * The reader's block should move on screen by exactly what the input asked for (the scroll of mode n, where nothing
 * corrects anything). Jump = how far it moved otherwise; wrong way = it moved against the scroll direction.
 */
function summarise(steps: Step[], intended: Record<Step["input"], number>, dir: 1 | -1) {
  const out: Record<string, { maxJump: number; wrongWay: number; steps: number }> = {};
  for (const input of ["wheel", "key"] as const) {
    const mine = steps.filter((s) => s.input === input && !s.atEdge);
    const seen = mine.map((s) => s.contentShift - s.scrolled); // the block's movement on screen
    out[input] = {
      maxJump: Math.round(Math.max(0, ...seen.map((v) => Math.abs(v + dir * intended[input]))) * 10) / 10,
      wrongWay: seen.filter((v) => dir * v > 2).length,
      steps: mine.length,
    };
  }
  return out;
}

test("SC-2: measures scroll anchoring in cases (a), (b) and (c) and saves anchor-harness.html", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const html = buildHarnessHtml();
  const harnessPath = testInfo.outputPath("anchor-harness.html");
  fs.writeFileSync(harnessPath, html, "utf8");
  console.log(`SC2-HARNESS ${harnessPath}`);
  await page.setViewportSize({ width: 1240, height: 1000 });
  await page.setContent(html);

  // What each input scrolls by itself: mode n, where neither the browser nor the code corrects anything.
  const intendedOf = (steps: Step[]) => {
    const median = (xs: number[]) => xs.sort((p, q) => p - q)[Math.floor(xs.length / 2)] ?? 0;
    const of = (input: Step["input"]) => Math.abs(median(steps.filter((s) => s.input === input && !s.atEdge).map((s) => s.scrolled)));
    return { wheel: of("wheel"), key: of("key") };
  };
  const nDown = await runCase(page, "n", 0, 1);
  const nUp = await runCase(page, "n", 150, -1);
  const down = intendedOf(nDown);
  const up = intendedOf(nUp);
  const result = {
    intended: { down, up },
    "a (native, down from 0)": summarise(await runCase(page, "a", 0, 1), down, 1),
    "b (off + correction, down from 0)": summarise(await runCase(page, "b", 0, 1), down, 1),
    "c (off + correction, up from 150)": summarise(await runCase(page, "b", 150, -1), up, -1),
    "c with native anchoring (up from 150)": summarise(await runCase(page, "a", 150, -1), up, -1),
    "c with anchoring off, no correction (up from 150)": summarise(nUp, up, -1),
    "n (off, no correction, down from 0)": summarise(nDown, down, 1),
  };
  console.log(`SC2-ANCHOR ${JSON.stringify(result)}`);
  await testInfo.attach("sc2-anchor.json", { body: JSON.stringify(result, null, 2), contentType: "application/json" });
  // The spec asserts only that it measured (the card); the numbers go to the notes.
  expect(down.wheel).toBeGreaterThan(0);
  expect(up.wheel).toBeGreaterThan(0);
});
