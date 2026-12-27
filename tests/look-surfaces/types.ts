// The look test (CONTRACTS K15, K16): how things on a screen line up, never recorded pixels. A card that
// shows something adds `tests/look-surfaces/<CARD>.ts`, whose default export is a list of LookSurface.
// tests-web/ may import this file, so it imports nothing but Playwright and the layout helpers.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ink } from "../layout-helpers";

/** Every `items` entry is a selector; a check takes every visible match, and a selector with none fails. */
export type LookCheck =
  | { kind: "edge"; side: "left" | "right" | "top" | "bottom"; of: "ink" | "box"; items: string[] }
  | { kind: "rows"; items: string[]; height: "row" | "compact" | "control" }
  | { kind: "centre"; items: string[] }
  | { kind: "apart"; items: string[] }
  | { kind: "inside"; items: string[]; shortened?: string };

export type LookSurface = { name: string; open(page: Page): Promise<void>; checks: LookCheck[] };

const SIZES = [[850, 600], [1240, 840], [1440, 900], [2560, 1415]] as const;
const HEIGHTS = { row: "--row-height", compact: "--row-height-compact", control: "--control-height" } as const;

async function settled(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
}

/** Every visible match of every selector; a selector with none is reported. */
async function matches(page: Page, selectors: string[], problems: string[]): Promise<{ name: string; item: Locator }[]> {
  const out: { name: string; item: Locator }[] = [];
  for (const selector of selectors) {
    const all = await page.locator(selector).filter({ visible: true }).all();
    if (!all.length) problems.push(`nothing matches ${selector}`);
    all.forEach((item, i) => out.push({ name: `${selector} #${i + 1}`, item }));
  }
  return out;
}

async function boxOf(item: Locator) {
  const box = await item.boundingBox();
  return box ? { ...box, left: box.x, right: box.x + box.width, top: box.y, bottom: box.y + box.height } : null;
}

/**
 * The one "nothing is cut" check. Every visible match, scrolled into view: its box (plus the 3 px focus ring
 * when it can take the keyboard) inside every clipping ancestor and the window on all four sides, and its
 * own text not cut. Elements matching `shortened` are excused from the text test.
 */
export async function inside(page: Page, selectors: string[], options: { shortened?: string } = {}): Promise<string[]> {
  await settled(page);
  const problems: string[] = [];
  for (const { name, item } of await matches(page, selectors, problems)) {
    const found = await item.evaluate((el, shortened) => {
      const out: string[] = [];
      const clips = (e: Element) => {
        const cs = getComputedStyle(e);
        return { x: cs.overflowX !== "visible", y: cs.overflowY !== "visible" };
      };
      const clipBox = (e: HTMLElement) => {
        const r = e.getBoundingClientRect();
        const left = r.left + e.clientLeft, top = r.top + e.clientTop;
        return { left, top, right: left + e.clientWidth, bottom: top + e.clientHeight };
      };
      const who = (e: Element) => e.tagName.toLowerCase() + (typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\s+/).join(".") : "");
      // A box that cannot be scrolled by hand must not be scrolled by this check either.
      const fixedScroll: [Element, number, number][] = [];
      for (let a = el.parentElement; a; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if ([cs.overflowX, cs.overflowY].some((v) => v === "hidden" || v === "clip")) fixedScroll.push([a, a.scrollLeft, a.scrollTop]);
      }
      el.scrollIntoView({ block: "center", inline: "nearest" });
      for (const [a, left, top] of fixedScroll) { a.scrollLeft = left; a.scrollTop = top; }

      const keyboard = el.matches("button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], summary, [tabindex]");
      const ring = keyboard ? 3 : 0;
      const r = el.getBoundingClientRect();
      const box = { left: r.left - ring, top: r.top - ring, right: r.right + ring, bottom: r.bottom + ring };
      const past = (limit: { left: number; top: number; right: number; bottom: number }, x: boolean, y: boolean) => [
        x && box.left < limit.left - 0.5 ? `left by ${(limit.left - box.left).toFixed(1)}` : "",
        y && box.top < limit.top - 0.5 ? `top by ${(limit.top - box.top).toFixed(1)}` : "",
        x && box.right > limit.right + 0.5 ? `right by ${(box.right - limit.right).toFixed(1)}` : "",
        y && box.bottom > limit.bottom + 0.5 ? `bottom by ${(box.bottom - limit.bottom).toFixed(1)}` : "",
      ].filter(Boolean).join(", ");

      const outside = past({ left: 0, top: 0, right: innerWidth, bottom: innerHeight }, true, true);
      if (outside) out.push(`outside the window: ${outside}`);
      // Walk the containing blocks: a fixed or absolute box is not clipped by ancestors it is not placed in.
      let position = getComputedStyle(el).position;
      for (let a = el.parentElement; a && a !== document.documentElement && a !== document.body; a = a.parentElement) {
        const cs = getComputedStyle(a);
        const holds = cs.transform !== "none" || (position === "absolute" && cs.position !== "static");
        if (position === "fixed" && !holds) continue;
        if (position === "absolute" && !holds) continue;
        const { x, y } = clips(a);
        if (x || y) {
          const cut = past(clipBox(a as HTMLElement), x, y);
          if (cut) out.push(`cut by ${who(a)}: ${cut}`);
        }
        position = cs.position;
      }

      // Its own text: no line of it past a box, up to the element itself, that clips.
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement!;
        if (!node.textContent?.trim() || (shortened && parent.closest(shortened))) continue;
        if (getComputedStyle(parent).visibility === "hidden" || parent.closest(".visually-hidden")) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (let a: Element | null = parent; a; a = a === el ? null : a.parentElement) {
          const { x, y } = clips(a);
          if (!x && !y) continue;
          const limit = clipBox(a as HTMLElement);
          const lost = [...range.getClientRects()].some((t) =>
            (x && (t.left < limit.left - 1 || t.right > limit.right + 1)) || (y && (t.top < limit.top - 2 || t.bottom > limit.bottom + 2)));
          if (lost) { out.push(`text cut: "${node.textContent.trim().slice(0, 40)}"`); break; }
        }
      }
      return out;
    }, options.shortened ?? "");
    problems.push(...found.map((problem) => `${name}: ${problem}`));
  }
  return problems;
}

async function run(page: Page, check: LookCheck): Promise<string[]> {
  if (check.kind === "inside") return inside(page, check.items, { shortened: check.shortened });
  await settled(page);
  const problems: string[] = [];
  const found = await matches(page, check.items, problems);
  if (check.kind === "rows") {
    const variable = HEIGHTS[check.height];
    const want = await page.evaluate((name) => {
      const probe = document.body.appendChild(document.createElement("div"));
      probe.style.blockSize = `var(${name})`;
      const height = probe.getBoundingClientRect().height;
      probe.remove();
      return height;
    }, variable);
    if (!want) problems.push(`${variable} is not declared`);
    for (const { name, item } of found) {
      const height = (await boxOf(item))?.height ?? 0;
      if (Math.abs(height - want) > 0.5) problems.push(`${name} is ${height} px high, not ${variable} (${want} px)`);
    }
    return problems;
  }
  if (check.kind === "apart") {
    const boxes: { name: string; box: NonNullable<Awaited<ReturnType<typeof boxOf>>> }[] = [];
    for (const { name, item } of found) boxes.push({ name, box: (await boxOf(item))! });
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
      const wide = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
      const high = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
      if (wide > 0.5 && high > 0.5) problems.push(`${a.name} overlaps ${b.name}`);
    }));
    return problems;
  }
  const values: { name: string; value: number }[] = [];
  for (const { name, item } of found) {
    if (check.kind === "centre") {
      const box = (await boxOf(item))!;
      values.push({ name, value: box.top + box.height / 2 });
    } else {
      values.push({ name, value: check.of === "ink" ? (await ink(item))[check.side] : (await boxOf(item))![check.side] });
    }
  }
  const all = values.map((v) => v.value);
  if (all.length && Math.max(...all) - Math.min(...all) > 1) {
    const what = check.kind === "centre" ? "centres" : `${check.side} ${check.of} edges`;
    problems.push(`${what} differ: ${values.map((v) => `${v.name} ${v.value.toFixed(1)}`).join("; ")}`);
  }
  return problems;
}

/** Every check of one surface, on a surface that is already open. An empty list is a pass. */
export async function checkSurface(page: Page, surface: LookSurface): Promise<string[]> {
  const problems: string[] = [];
  for (const check of surface.checks) problems.push(...(await run(page, check)).map((p) => `${surface.name} [${check.kind}] ${p}`));
  return problems;
}

export function uniqueNames(surfaces: LookSurface[]): LookSurface[] {
  const seen = new Set<string>();
  for (const { name } of surfaces) {
    if (seen.has(name)) throw new Error(`two look surfaces are called ${name}`);
    seen.add(name);
  }
  return surfaces;
}

/** Every `.ts` file in the folder but `types.ts`; a folder with none fails, so the run cannot pass empty. */
export async function loadSurfaces(folder: string): Promise<LookSurface[]> {
  const files = readdirSync(folder).filter((file) => file.endsWith(".ts") && file !== "types.ts").sort();
  if (!files.length) throw new Error(`no surface files in ${folder}`);
  const surfaces: LookSurface[] = [];
  for (const file of files) surfaces.push(...((await import(pathToFileURL(path.resolve(folder, file)).href)).default as LookSurface[]));
  return uniqueNames(surfaces);
}

/** The checks scroll things into view; the dark run has to start from the screen as it was opened. */
type Scrolled = { __lookScroll?: [Element, number, number][] };
const rememberScroll = (page: Page) => page.evaluate(() => {
  (window as Scrolled).__lookScroll = [...document.querySelectorAll("*")].filter((e) => e.scrollHeight > e.clientHeight || e.scrollWidth > e.clientWidth)
    .map((e) => [e, e.scrollTop, e.scrollLeft]);
});
const scrollBack = (page: Page) => page.evaluate(() => {
  for (const [e, top, left] of (window as Scrolled).__lookScroll ?? []) { e.scrollTop = top; e.scrollLeft = left; }
});

export function lookTests(surfaces: LookSurface[]) {
  // Each test opens its own page, so the workers may share this file out.
  test.describe.configure({ mode: "parallel" });
  const look = async (page: Page, surface: LookSurface, width: number, height: number) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: "light" });
    await surface.open(page);
    await rememberScroll(page);
    expect(await checkSurface(page, surface)).toEqual([]);
  };
  for (const surface of surfaces) {
    for (const [width, height] of SIZES) {
      test(`look: ${surface.name} ${width}x${height}`, async ({ page }) => {
        await look(page, surface, width, height);
        await scrollBack(page);
        await page.emulateMedia({ colorScheme: "dark" });
        expect(await checkSurface(page, surface), "in dark").toEqual([]);
      });
    }
    test(`look: ${surface.name} 1440x900 Color`, async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem("folio.workspace.appearance", JSON.stringify({ palette: "color" })));
      await look(page, surface, 1440, 900);
      await expect(page.locator("html")).toHaveAttribute("data-palette", "color");
    });
  }
}
