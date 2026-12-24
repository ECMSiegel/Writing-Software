import { test, expect, type Page } from "@playwright/test";
import { seedSections, watchWrites, writeKind, writesSince, writeMark } from "./helpers/sectionScroll";

// SC-23b: "Scroll through sections" holds still.
// (1) A sidebar row clicked while the view is still moving (an End-key scroll, trackpad momentum) wins: the section
//     ends at the view's top with the caret in sight; the writer's own wheel or key after the click wins at once.
// (2) Scrolling by hand with sections of different lengths: no painted frame moves the content at the top of the view
//     against the scroll by more than 2 px. "Painted" is read by a ResizeObserver made after the app's, on an element
//     that is resized every frame, so it runs after the app's own correction in the same frame, just before paint.
//     The observer is made anew every frame: observers run in the order they were made, and a remount of the pane
//     makes the window's observer anew, so one made once before the edit would then read before the correction.
//     A requestAnimationFrame read comes before that correction and sees frames that are never painted (notes/SC-23b.md).
// Momentum cannot be made by a test: it is played in the page as decaying wheel events, each followed by the scroll it
// would make, 16 ms apart. The setting has no row until SC-18, so it is stored in the project (SC-3's helper).

type Layout = "pages" | "continuous";
const idOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const editorOf = (page: Page, n: number) => page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true });
const rowOf = (page: Page, n: number) =>
  page.locator('.sidebar-group[data-group="manuscript"] .entry-row .entry-main').filter({ hasText: new RegExp(`^Section ${n}$`) });
const words = (n: number, tag: string) => Array.from({ length: n }, (_, i) => `${tag}w${i}`).join(" ");
/** Sections of one to five paragraphs (40 to 160 words each): one to two sheets, never the same height running. */
const blocks = (i: number) =>
  Array.from({ length: (i % 5) + 1 }, (_, k) => ({ type: "paragraph", content: [{ type: "text", text: words(40 + 30 * k, `s${i}k${k}`) }] }));

async function open(page: Page, layout: Layout, zoom = 100) {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await watchWrites(page);
  await seedSections(page, { count: 40, scroll: true, blocks });
  await page.evaluate(([mode, zoom]) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const proj = JSON.parse(localStorage.getItem(key)!);
    proj.pageLayout = { paper: "letter", margin: 96, ...(proj.pageLayout ?? {}), zoom, mode };
    localStorage.setItem(key, JSON.stringify(proj));
  }, [layout, zoom] as const);
  await page.reload();
  await expect(page.locator(".section-scroll")).toHaveCount(1, { timeout: 60_000 });
  await expect(editorOf(page, 1)).toBeVisible({ timeout: 60_000 });
  await settle(page);
}

/** Waits until the scroller's place, its height and the number of live editors have not changed for 10 frames. */
async function settle(page: Page) {
  await page.evaluate(() => new Promise<void>((done) => {
    const sc = document.querySelector(".writer-scroll")!;
    let last = "";
    let still = 0;
    const started = performance.now();
    const tick = () => {
      const now = `${sc.scrollTop}:${sc.scrollHeight}:${document.querySelectorAll(".section-slot .ProseMirror").length}`;
      still = now === last ? still + 1 : 0;
      last = now;
      if (still >= 10 || performance.now() - started > 8_000) done();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
}

type Frame = {
  f: number; node: number; st: number; moved: number; first: { id: string; top: number } | null; block: { k: string; top: number } | null;
  target: number | null; kTop: number | null; vis?: Record<string, number>;
};
/**
 * Samples every frame just before paint: the first section in view and its top, the first text block in view and its
 * top, and the top of `target` (if given). Also counts ResizeObserver loop errors (a notification left for the next
 * frame would mean a change after this read). With `drive`, the page itself scrolls by `step` px at the start of each of
 * `frames` frames, as a reader's hand would, and each sample says how far that moved the view (`moved`). With `track`
 * (a key from `topBlock`), each sample also has that text block's top (`kTop`, null when it is not drawn). The scroller
 * is looked up at every read (a remount replaces it; `node` counts the scrollers seen). With `track`, `vis` also has the
 * top of every text block drawn in the view (SC-10c).
 */
async function startFrames(page: Page, target?: string, drive?: { step: number; frames: number }, track?: string) {
  await page.evaluate(([target, drive, track]) => {
    const w = window as unknown as { __frames: unknown[]; __run: number; __loop: number };
    const scroller = () => document.querySelector<HTMLElement>(".writer-scroll")!;
    const nodes = new WeakMap<Element, number>();
    let count = 0;
    const run = (w.__run = (w.__run || 0) + 1);
    const out: unknown[] = (w.__frames = []);
    w.__loop = 0;
    let f = 0;
    let moved = 0;
    const read = () => {
      const sc = scroller();
      if (!nodes.has(sc)) nodes.set(sc, ++count);
      const view = sc.getBoundingClientRect();
      let first: { id: string; top: number } | null = null;
      for (const s of document.querySelectorAll<HTMLElement>(".section-scroll > .section-slot")) {
        const r = s.getBoundingClientRect();
        if (r.bottom > view.top + 1) { first = { id: s.dataset.entry!, top: r.top - view.top }; break; }
      }
      let block: { k: string; top: number } | null = null;
      for (const b of document.querySelectorAll<HTMLElement>(".section-slot .ProseMirror > *")) {
        const r = b.getBoundingClientRect();
        if (r.height > 0 && r.bottom > view.top + 1) {
          block = { k: `${b.closest<HTMLElement>(".section-slot")!.dataset.entry}:${[...b.parentElement!.children].indexOf(b)}`, top: r.top - view.top };
          break;
        }
      }
      const t = target ? document.querySelector(`.section-slot[data-entry="${target}"]`) : null;
      const [kId, kIndex] = (track ?? ":").split(":");
      const k = track ? document.querySelector(`.section-slot[data-entry="${kId}"] .ProseMirror`)?.children[Number(kIndex)] : null;
      const kTop = k && k.getBoundingClientRect().height > 0 ? k.getBoundingClientRect().top - view.top : null;
      const vis: Record<string, number> = {};
      if (track) for (const b of sc.querySelectorAll<HTMLElement>(".section-slot .ProseMirror > *")) {
        const r = b.getBoundingClientRect();
        if (r.height > 0 && r.bottom > view.top + 1 && r.top < view.bottom - 1)
          vis[`${b.closest<HTMLElement>(".section-slot")!.dataset.entry}:${[...b.parentElement!.children].indexOf(b)}`] = r.top - view.top;
      }
      return { f, node: nodes.get(sc)!, st: sc.scrollTop, moved, first, block, target: t ? t.getBoundingClientRect().top - view.top : null, kTop, vis };
    };
    let host: HTMLElement = document.body;
    for (let i = 0; i < 80; i++) host = host.appendChild(document.createElement("div"));
    host.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none";
    let ro: ResizeObserver | null = null;
    window.addEventListener("error", (e) => { if (w.__run === run && String(e.message).includes("ResizeObserver")) w.__loop += 1; });
    const tick = () => {
      ro?.disconnect();
      if (w.__run !== run) return;
      f += 1;
      moved = 0;
      if (drive && f <= drive.frames) {
        const sc = scroller();
        const before = sc.scrollTop;
        sc.scrollTop = before + drive.step;
        moved = sc.scrollTop - before;
      }
      host.style.width = `${(f % 2) + 1}px`;
      ro = new ResizeObserver(() => { if (w.__run === run) out.push(read()); });
      ro.observe(host);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, [target, drive, track] as const);
}
const stopFrames = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __frames: unknown[]; __run: number; __loop: number };
    w.__run += 1;
    return { frames: w.__frames, loop: w.__loop };
  }) as Promise<{ frames: Frame[]; loop: number }>;

/** Each pair of painted frames: how far the first section (or text block) in view in the earlier one moved on screen. */
function moves(frames: Frame[], key: "first" | "block") {
  const out: { f: number; dy: number }[] = [];
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1][key];
    const b = frames[i][key];
    const same = a && b && (key === "first" ? (a as { id: string }).id === (b as { id: string }).id : (a as { k: string }).k === (b as { k: string }).k);
    if (a && b && same) out.push({ f: frames[i].f, dy: Math.round((b.top - a.top) * 10) / 10 });
  }
  return out;
}

/** The caret of section `n`: focused, where it is, and whether its line is inside the view. */
const caretOf = (page: Page, n: number) =>
  editorOf(page, n).evaluate((el) => {
    const view = (el as unknown as { editor: { view: { hasFocus(): boolean; state: { selection: { from: number } }; coordsAtPos(p: number): { top: number; bottom: number } } } }).editor.view;
    const box = document.querySelector(".writer-scroll")!.getBoundingClientRect();
    const at = view.coordsAtPos(view.state.selection.from);
    return { focus: view.hasFocus() && document.activeElement === el, from: view.state.selection.from, inSight: at.top >= box.top && at.bottom <= box.bottom };
  });
/** A slot's top against the view's top, read in a frame (after that frame's scroll events). */
const topOf = (page: Page, id: string) =>
  page.evaluate((id) => new Promise<number>((done) => requestAnimationFrame(() => {
    const sc = document.querySelector(".writer-scroll")!;
    done(document.querySelector(`.section-slot[data-entry="${id}"]`)!.getBoundingClientRect().top - sc.getBoundingClientRect().top);
  })), id);

/**
 * Trackpad momentum, played in the page: from now on, every 16 ms a wheel event whose size decays by `decay`, then the
 * scroll it makes, until `count` events or `momentum(page, "stop")`. `momentum(page, "gap")` leaves 120 ms before the
 * next event (a new gesture); `momentum(page, "boost")` makes the next event three times as strong.
 */
async function startMomentum(page: Page, input: { size: number; decay: number; count: number }) {
  await page.evaluate((m) => {
    const w = window as unknown as { __momentum: string; __momentumDone: boolean };
    w.__momentum = "";
    w.__momentumDone = false;
    const sc = document.querySelector<HTMLElement>(".writer-scroll")!;
    let size = m.size;
    let at = performance.now();
    let n = 0;
    const step = () => {
      const cmd = w.__momentum;
      w.__momentum = "";
      if (cmd === "stop" || n >= m.count) { w.__momentumDone = true; return; }
      if (cmd === "gap") { at += 120; window.setTimeout(step, 120); return; }
      n += 1;
      const delta = size * (cmd === "boost" ? 3 : 1);
      const event = new WheelEvent("wheel", { deltaY: delta, bubbles: true, cancelable: true });
      Object.defineProperty(event, "timeStamp", { value: at });
      sc.dispatchEvent(event);
      sc.scrollTop += delta;
      size *= m.decay;
      at += 16;
      window.setTimeout(step, 16);
    };
    step();
  }, input);
}
const momentum = (page: Page, cmd: "stop" | "gap" | "boost") =>
  page.evaluate((cmd) => { (window as unknown as { __momentum: string }).__momentum = cmd; }, cmd);
const momentumDone = (page: Page) => page.waitForFunction(() => (window as unknown as { __momentumDone: boolean }).__momentumDone);

/**
 * Until the sections around the view have mounted (their count and the scroll height still for 10 frames). WebKit
 * cancels a wheel's or a key's scroll still under way when a correction writes the scroll position (dump6.log), as
 * it did before SC-23b, so the writer's own input is tested once the corrections are over.
 */
const drawn = (page: Page) =>
  page.evaluate(() => new Promise<void>((done) => {
    const sc = document.querySelector(".writer-scroll")!;
    let last = "";
    let still = 0;
    const t0 = performance.now();
    const tick = () => {
      const now = `${sc.scrollHeight}:${document.querySelectorAll(".section-slot .ProseMirror").length}`;
      still = now === last ? still + 1 : 0;
      last = now;
      if (still >= 10 || performance.now() - t0 > 8000) done(); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));

/** The first text block in view: `<section id>:<index>`, its top against the view's top, and the scroll position. */
const topBlock = (page: Page) => page.evaluate(() => {
  const sc = document.querySelector(".writer-scroll")!;
  const view = sc.getBoundingClientRect();
  for (const b of document.querySelectorAll<HTMLElement>(".section-slot .ProseMirror > *")) {
    const r = b.getBoundingClientRect();
    if (r.height > 0 && r.bottom > view.top + 1)
      return { k: `${b.closest<HTMLElement>(".section-slot")!.dataset.entry}:${[...b.parentElement!.children].indexOf(b)}`, top: r.top - view.top, st: sc.scrollTop };
  }
  throw new Error("no text block in view");
});
/** The top of text block `k` (from `topBlock`) against the view's top; null when it is not drawn. */
const blockTop = (page: Page, k: string) => page.evaluate((k) => {
  const [id, index] = k.split(":");
  const b = document.querySelector(`.section-slot[data-entry="${id}"] .ProseMirror`)?.children[Number(index)];
  return b ? b.getBoundingClientRect().top - document.querySelector(".writer-scroll")!.getBoundingClientRect().top : null;
}, k);
/** The number of the section just above the first one in view. */
const aboveTop = (page: Page) => page.evaluate(() => {
  const view = document.querySelector(".writer-scroll")!.getBoundingClientRect();
  const slots = [...document.querySelectorAll<HTMLElement>(".section-scroll > .section-slot")];
  const i = slots.findIndex((s) => s.getBoundingClientRect().bottom > view.top + 1);
  return Number(slots[i - 1].dataset.entry!.slice(-12));
});

/** Caret in Section 2, the view at the top and still; returns a write mark. */
async function caretInSection2(page: Page) {
  await page.locator(".writer-scroll").evaluate((el) => { el.scrollTop = 0; });
  await settle(page);
  await editorOf(page, 2).click();
  await expect(editorOf(page, 2)).toBeFocused();
  await settle(page);
  return writeMark(page);
}

/** After a row click: the section's top at the view's top (within 2 px) in every painted frame once it arrived. */
function heldAfterArrival(frames: Frame[]) {
  const first = frames.findIndex((x) => x.target !== null && Math.abs(x.target) <= 2);
  expect(first, "the clicked section arrives at the view's top").toBeGreaterThanOrEqual(0);
  const off = frames.slice(first).filter((x) => x.target === null || Math.abs(x.target) > 2);
  expect(off.map((x) => [x.f, x.target === null ? null : Math.round(x.target)]), "painted frames that left the clicked section after it arrived").toEqual([]);
}

for (const layout of ["pages", "continuous"] as Layout[]) {
  test.describe(layout === "pages" ? "Page view" : "continuous view", () => {
    test("End, then a row click at once: the clicked section ends at the view's top with the caret in sight", async ({ page }) => {
      test.setTimeout(240_000);
      await open(page, layout);
      for (const n of [30, 12]) {
        const mark = await caretInSection2(page);
        await startFrames(page, idOf(n));
        await page.keyboard.press("End");
        await rowOf(page, n).click();
        await expect(editorOf(page, n)).toBeFocused();
        await settle(page);
        await page.waitForTimeout(400);
        await settle(page);
        const { frames } = await stopFrames(page);
        console.log(`SC-23b ${layout} End then Section ${n}: scrollTop by painted frame ${frames.map((x) => Math.round(x.st)).join(",")}`);
        expect(Math.abs(await topOf(page, idOf(n))), `Section ${n}'s top at the view's top`).toBeLessThanOrEqual(2);
        expect(await caretOf(page, n)).toEqual({ focus: true, from: 1, inSight: true });
        heldAfterArrival(frames);
        expect((await writesSince(page, mark)).filter((w) => writeKind(w.key) !== "ui"), "nothing written").toEqual([]);
      }
    });

    test("momentum still arriving after a row click is undone: the clicked section stays at the view's top", async ({ page }) => {
      test.setTimeout(240_000);
      await open(page, layout);
      const mark = await caretInSection2(page);
      await startFrames(page, idOf(30));
      await startMomentum(page, { size: 120, decay: 0.96, count: 60 });
      await page.waitForTimeout(80);
      await rowOf(page, 30).click();
      await expect(editorOf(page, 30)).toBeFocused();
      await momentumDone(page);
      await settle(page);
      const { frames } = await stopFrames(page);
      console.log(`SC-23b ${layout} momentum then Section 30: scrollTop by painted frame ${frames.map((x) => Math.round(x.st)).join(",")}`);
      expect(Math.abs(await topOf(page, idOf(30))), "Section 30's top at the view's top").toBeLessThanOrEqual(2);
      expect(await caretOf(page, 30)).toEqual({ focus: true, from: 1, inSight: true });
      heldAfterArrival(frames);
      expect((await writesSince(page, mark)).filter((w) => writeKind(w.key) !== "ui"), "nothing written").toEqual([]);
    });

    test("the writer's own input after the click wins at once: a wheel, a key, a new stream after a gap, a stronger event", async ({ page }) => {
      test.setTimeout(240_000);
      await open(page, layout);
      const box = (await page.locator(".writer-scroll").boundingBox())!;
      // Each: momentum is moving when the row is clicked, and the writer acts while it would still be undone.
      // A5: a row returns to where its section was left, so Section 30 is left at its top before each click.
      const leaveAtTop = async () => {
        await page.locator(`.section-slot[data-entry="${idOf(30)}"]`).evaluate((el) => el.scrollIntoView());
        await settle(page);
        await page.waitForTimeout(400); // its place is noted at rest
        await settle(page);
      };
      const acts: [string, () => Promise<void>][] = [
        ["a wheel over the writing", async () => {
          await momentum(page, "stop"); // a touch on the trackpad stops momentum
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.mouse.wheel(0, 400);
        }],
        ["PageDown", async () => {
          await momentum(page, "stop");
          await page.keyboard.press("PageDown");
        }],
      ];
      for (const [what, act] of acts) {
        await leaveAtTop();
        await caretInSection2(page);
        await startMomentum(page, { size: 120, decay: 0.985, count: 400 });
        await page.waitForTimeout(80);
        await rowOf(page, 30).click();
        await expect(editorOf(page, 30)).toBeFocused();
        await drawn(page); // momentum still arriving and held
        expect(Math.abs(await topOf(page, idOf(30))), `before ${what}: Section 30 held at the top`).toBeLessThanOrEqual(2);
        await act();
        await momentumDone(page);
        await settle(page);
        await page.waitForTimeout(400);
        await settle(page);
        const top = await topOf(page, idOf(30));
        console.log(`SC-23b ${layout} ${what} after the click: Section 30's top ${top.toFixed(1)} px`);
        expect(top, `${what}: the view moved down from Section 30 and stayed`).toBeLessThan(-200);
      }
      // A stream that pauses (a new gesture) or grows stronger is the writer's input, not momentum: what follows stays.
      for (const cmd of ["gap", "boost"] as const) {
        await leaveAtTop();
        await caretInSection2(page);
        await startMomentum(page, { size: 120, decay: 0.985, count: 400 });
        await page.waitForTimeout(80);
        await rowOf(page, 30).click();
        await expect(editorOf(page, 30)).toBeFocused();
        await settle(page); // the stream is still being undone here
        expect(Math.abs(await topOf(page, idOf(30))), `before the ${cmd}: Section 30 held at the top`).toBeLessThanOrEqual(2);
        await momentum(page, cmd);
        await page.waitForTimeout(300);
        await momentum(page, "stop");
        await momentumDone(page);
        await settle(page);
        const top = await topOf(page, idOf(30));
        console.log(`SC-23b ${layout} a ${cmd} in the stream: Section 30's top ${top.toFixed(1)} px`);
        expect(top, `after a ${cmd}: the scroll that followed was kept`).toBeLessThan(-200);
      }
    });

    test("a second row click while the first is still held: the newest click wins", async ({ page }) => {
      test.setTimeout(240_000);
      await open(page, layout);
      const mark = await caretInSection2(page);
      await startMomentum(page, { size: 120, decay: 0.985, count: 150 });
      await page.waitForTimeout(80);
      await rowOf(page, 30).click();
      await expect(editorOf(page, 30)).toBeFocused();
      await page.waitForTimeout(400); // momentum still arriving and held at Section 30
      expect(Math.abs(await topOf(page, idOf(30))), "Section 30 held at the top before the second click").toBeLessThanOrEqual(2);
      await startFrames(page, idOf(12));
      await rowOf(page, 12).click();
      await expect(editorOf(page, 12)).toBeFocused();
      await momentumDone(page);
      await settle(page);
      await page.waitForTimeout(300);
      await settle(page);
      const { frames } = await stopFrames(page);
      const top = await topOf(page, idOf(12));
      console.log(`SC-23b ${layout} second click, Section 12: top ${top.toFixed(1)} px; scrollTop by painted frame ${frames.map((x) => Math.round(x.st)).join(",")}`);
      expect(Math.abs(top), "Section 12's top at the view's top").toBeLessThanOrEqual(2);
      expect(await caretOf(page, 12)).toEqual({ focus: true, from: 1, inSight: true });
      heldAfterArrival(frames);
      expect((await writesSince(page, mark)).filter((w) => writeKind(w.key) !== "ui"), "nothing written").toEqual([]);
    });

    for (const zoom of layout === "pages" ? [100, 75] : [100, 125])
    test(`sections deleted, added, merged or moved above the view: the text at the top stays in every painted frame, and a wheel then moves it by the wheel only (after an undo or a split too)${zoom === 100 ? "" : `, ${zoom}%`}`, async ({ page }) => {
      test.setTimeout(300_000);
      await open(page, layout, zoom);
      const sc = page.locator(".writer-scroll");
      const box = (await sc.boundingBox())!;
      const still = async () => { await settle(page); await page.waitForTimeout(300); await settle(page); await drawn(page); };
      const menu = async (n: number, item: string) => {
        await rowOf(page, n).click({ button: "right" });
        await page.getByRole("menuitem", { name: item, exact: true }).click();
      };
      const rows = () => page.locator('.sidebar-group[data-group="manuscript"] .entry-row').count();
      // Each edit is made from the sidebar while the view rests near Section 19, well below the sections it changes.
      // A merge of live sections remounts every editor (App's remountEditors; the pane is keyed on the editor epoch in
      // src/app/paneWriter.tsx): the view and its text must hold through that reload too (SC-10b), and `reload` says the
      // scene did reload (two scrollers seen) or did not (one). An undone deletion is put back in place (B2) and reloads
      // nothing. Section 10 is live (within LIVE_CAP of the view) and holds no caret: its deletion reloads nothing
      // either. A split of the section that holds the caret reloads
      // and SC-13 then reveals the new section with the caret, which must be in sight; so does adding a section.
      const edits: [string, boolean, boolean | null, () => Promise<void>, (() => Promise<void>)?][] = [
        ["Section 10 deleted", true, false, async () => { await menu(10, "Delete"); await expect(rowOf(page, 10)).toHaveCount(0); }],
        ["the deletion undone", true, false, async () => {
          await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();
          await expect(rowOf(page, 10)).toHaveCount(1);
        }],
        ["the section above the top one moved below it", true, null, async () => { await menu(await aboveTop(page), "Move down"); }],
        ["Section 11 merged into Section 10", true, null, async () => { await menu(10, "Merge with next section"); await expect(rowOf(page, 11)).toHaveCount(0); }],
        ["the section above the top one merged into the one before it", true, true, async () => {
          // The two sections just above the first one in view, in their order on the page.
          const [n, next] = await page.evaluate(() => {
            const view = document.querySelector(".writer-scroll")!.getBoundingClientRect();
            const slots = [...document.querySelectorAll<HTMLElement>(".section-scroll > .section-slot")];
            const i = slots.findIndex((s) => s.getBoundingClientRect().bottom > view.top + 1);
            return [slots[i - 2], slots[i - 1]].map((s) => Number(s.dataset.entry!.slice(-12)));
          });
          await expect(editorOf(page, n), "the merged sections are live").toHaveCount(1);
          await expect(editorOf(page, next), "the merged sections are live").toHaveCount(1);
          await menu(n, "Merge with next section");
          await expect(rowOf(page, next)).toHaveCount(0);
        }],
        ["Section 10 split at its caret", false, null, async () => {
          const n = await rows();
          await menu(10, "Split section at cursor");
          await expect.poll(rows).toBe(n + 1);
        }, async () => {
          // The caret in the middle of Section 10's text first (split works at the caret), then the view goes back down.
          await rowOf(page, 10).click();
          await still();
          await editorOf(page, 10).click();
          await expect(editorOf(page, 10)).toBeFocused();
        }],
        ["a new section below Section 10", false, null, async () => {
          const n = await rows();
          await menu(10, "New section below");
          const dialog = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "New section" }) });
          await dialog.getByRole("textbox", { name: "Title" }).fill("Added");
          await dialog.getByRole("button", { name: "Save" }).click();
          await expect.poll(rows).toBe(n + 1);
        }],
      ];
      for (const [what, stays, reload, edit, prepare] of edits) {
        if (prepare) await prepare();
        await sc.evaluate((el) => { el.scrollTop = el.scrollHeight * 0.5; });
        await still();
        const before = await topBlock(page);
        await startFrames(page, undefined, undefined, before.k);
        await edit();
        await still();
        const { frames } = await stopFrames(page);
        const scrollers = new Set(frames.map((x) => x.node)).size;
        // Absolute: in every painted frame the text block that was at the top is drawn where it was.
        const off = frames.filter((x) => x.kTop === null || Math.abs(x.kTop - before.top) > 2).map((x) => [x.f, x.kTop === null ? null : Math.round(x.kTop)]);
        // SC-10c: every other text block drawn in the view is where it was before the edit or where it ends up, never
        // anywhere else for a frame (a section above it drawn at the wrong height for a moment).
        const start = frames[0].vis!;
        const end = frames[frames.length - 1].vis!;
        const below = frames.flatMap((x) => Object.entries(x.vis!).filter(([k, y]) => (k in start || k in end) &&
          !(k in start && Math.abs(y - start[k]) <= 2) && !(k in end && Math.abs(y - end[k]) <= 2))
          .slice(0, 1).map(([k, y]) => [x.f, k.slice(-4), Math.round(y - (start[k] ?? end[k]))]));
        const after = await blockTop(page, before.k);
        // Where the focused editor draws its caret (its own coordinates: an empty paragraph has no range box).
        const caret = await page.evaluate(() => {
          const view = document.querySelector(".writer-scroll")!.getBoundingClientRect();
          const el = document.querySelector(".section-slot .ProseMirror:focus") as (Element & { editor?: { view: { coordsAtPos(p: number): { top: number } }; state: { selection: { head: number } } } }) | null;
          return el?.editor ? el.editor.view.coordsAtPos(el.editor.state.selection.head).top - view.top : null;
        });
        const from = await topBlock(page);
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        const dy = from.st >= 300 ? -300 : 300; // up, or down when the view is at the top
        await page.mouse.wheel(0, dy);
        await still();
        const wheeled = await blockTop(page, from.k);
        console.log(`SC-10b ${layout} ${zoom}% ${what}: ${frames.length} painted frames, ${scrollers} scroller(s), off ${JSON.stringify(off.slice(0, 6))}, below ${JSON.stringify(below.slice(0, 6))}`);
        console.log(`SC-23b ${layout} ${what}: text ${before.k.slice(-4)} at ${before.top.toFixed(1)} (scrollTop ${Math.round(before.st)}), after the edit ${after?.toFixed(1)}; then text ${from.k.slice(-4)} at ${from.top.toFixed(1)} (scrollTop ${Math.round(from.st)}), after a ${dy} px wheel ${wheeled?.toFixed(1)}`);
        if (stays) {
          expect.soft(Math.abs((after ?? Infinity) - before.top), `${what}: the text at the view's top stays where it was`).toBeLessThanOrEqual(2);
          expect.soft(moves(frames, "block").filter((m) => Math.abs(m.dy) > 2), `${what}: painted frames where the text at the top moved`).toEqual([]);
          expect.soft(off, `${what}: painted frames where the text that was at the top is not drawn where it was`).toEqual([]);
          expect.soft(below, `${what}: painted frames where text further down the view is drawn out of place`).toEqual([]);
        } else {
          await expect.soft(page.locator(".section-slot .ProseMirror:focus"), `${what}: an editor holds the caret`).toHaveCount(1);
          expect.soft(caret !== null && caret >= 0 && caret < box.height, `${what}: SC-13's reveal puts the caret in sight (${caret})`).toBe(true);
        }
        if (reload !== null) expect.soft(scrollers, `${what}: ${reload ? "the sections reloaded (a new scroller)" : "nothing reloaded"}`).toBe(reload ? 2 : 1);
        expect.soft(Math.abs((wheeled ?? Infinity) - from.top + dy), `${what}: a 300 px wheel then moves the text 300 px, no more`).toBeLessThanOrEqual(2);
      }
    });
  });
}

for (const [layout, zoom] of [["pages", 100], ["pages", 75], ["continuous", 100], ["continuous", 125]] as [Layout, number][]) {
  test(`scrolling by hand, ${layout} ${zoom}%: no painted frame moves the top of the view against the scroll`, async ({ page }) => {
    test.setTimeout(300_000);
    await open(page, layout, zoom);
    const sc = page.locator(".writer-scroll");
    const box = (await sc.boundingBox())!;
    const focusTop = () => page.locator(".section-slot .ProseMirror").filter({ visible: true }).first().evaluate((el) => (el as HTMLElement).focus({ preventScroll: true }));
    const mark = await writeMark(page);
    // Up through sections never drawn (their place-holders are estimates until they mount above the reader), down again.
    const scenes: [string, -1 | 0 | 1, () => Promise<void>][] = [
      ["a jump to the end, then still", 0, () => sc.evaluate((el) => { el.scrollTop = el.scrollHeight; })],
      ["100 wheel steps of 300 px up", -1, async () => { for (let k = 0; k < 100; k++) { await page.mouse.wheel(0, -300); await page.waitForTimeout(16); } }],
      ["PageUp 8 times", -1, async () => { await focusTop(); for (let k = 0; k < 8; k++) { await page.keyboard.press("PageUp"); await page.waitForTimeout(120); } }],
      ["a jump past the middle, then still", 0, () => sc.evaluate((el) => { el.scrollTop = el.scrollHeight * 0.55; })],
      ["40 wheel steps of 120 px up", -1, async () => { for (let k = 0; k < 40; k++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(16); } }],
      ["PageDown 8 times", 1, async () => { await focusTop(); for (let k = 0; k < 8; k++) { await page.keyboard.press("PageDown"); await page.waitForTimeout(120); } }],
    ];
    for (const [scene, dir, act] of scenes) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await startFrames(page);
      await act();
      await settle(page);
      await page.waitForTimeout(300);
      await settle(page);
      const { frames, loop } = await stopFrames(page);
      // Up (-1): the content moves down; down (1): up; a jump (0): it holds still once there.
      const against = (m: { dy: number }) => (dir === 1 ? m.dy > 2 : dir === -1 ? m.dy < -2 : Math.abs(m.dy) > 2);
      const bad = moves(frames, "first").filter(against);
      const badText = moves(frames, "block").filter(against);
      console.log(`SC-23b ${layout} ${zoom}% ${scene}: ${frames.length} painted frames; against the scroll: sections ${bad.length}, text ${badText.length}; loop errors ${loop}`);
      expect(frames.length, `${scene}: frames sampled`).toBeGreaterThan(20);
      expect(loop, `${scene}: no ResizeObserver change left for the next frame`).toBe(0);
      expect(bad, `${scene}: painted frames where the first section in view moved against the scroll`).toEqual([]);
      expect(badText, `${scene}: painted frames where the first text block in view moved against the scroll`).toEqual([]);
    }
    expect((await writesSince(page, mark)).filter((w) => writeKind(w.key) !== "ui"), "scrolling writes no project or journal key").toEqual([]);
  });
}

for (const [layout, zoom] of [["pages", 100], ["pages", 75], ["continuous", 100], ["continuous", 125]] as [Layout, number][]) {
  test(`scrolling by hand frame by frame, ${layout} ${zoom}%: the top of the view moves exactly as far as the scroll`, async ({ page }) => {
    test.setTimeout(300_000);
    await open(page, layout, zoom);
    const sc = page.locator(".writer-scroll");
    const mark = await writeMark(page);
    await sc.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await settle(page);
    // Up through sections never drawn, a scroll event every frame (as trackpad scrolling and momentum make), then down.
    for (const [what, drive] of [["up 150 px a frame", { step: -150, frames: 200 }], ["down 150 px a frame", { step: 150, frames: 100 }]] as const) {
      await startFrames(page, undefined, drive);
      await page.waitForFunction((n) => ((window as unknown as { __frames: { f: number }[] }).__frames.at(-1)?.f ?? 0) > n, drive.frames + 5);
      await settle(page);
      const { frames, loop } = await stopFrames(page);
      // Between two painted frames the text at the top moves by minus what the scroll moved, and by nothing else.
      const jumps: [number, number][] = [];
      for (let i = 1; i < frames.length; i++) {
        const a = frames[i - 1].block;
        const b = frames[i].block;
        if (!a || !b || a.k !== b.k) continue;
        const scrolled = frames.filter((x) => x.f > frames[i - 1].f && x.f <= frames[i].f).reduce((n, x) => n + x.moved, 0);
        const jump = b.top - a.top + scrolled;
        if (Math.abs(jump) > 2) jumps.push([frames[i].f, Math.round(jump)]);
      }
      console.log(`SC-23b ${layout} ${zoom}% ${what}: ${frames.length} painted frames, scrolled ${Math.round(frames.reduce((n, x) => n + x.moved, 0))} px; jumps over 2 px ${jumps.length} ${JSON.stringify(jumps.slice(0, 8))}; loop errors ${loop}`);
      expect(loop, `${what}: no ResizeObserver change left for the next frame`).toBe(0);
      expect(jumps, `${what}: painted frames where the text at the top moved other than with the scroll ([frame, px])`).toEqual([]);
    }
    expect((await writesSince(page, mark)).filter((w) => writeKind(w.key) !== "ui"), "scrolling writes no project or journal key").toEqual([]);
  });
}
