import { expect, type Page } from "@playwright/test";

// SC-21: the section trial harness (src/editor/sectionTrial.tsx), reached only in a VITE_SC_TRIAL=1 build
// with window.__SC_TRIAL__ set before the page's scripts run. Every spec that uses it skips without the switch.
export const trialOff = process.env.VITE_SC_TRIAL !== "1";

export type TrialSection = { id: string; content: unknown };
export type TrialInput = {
  sections: TrialSection[];
  cap: number;
  layout: "pages" | "continuous";
  tick?: "shared" | "local";
  force?: string[];
  anchorMode?: "sc21" | "no-live";
};

/** One paragraph of `words` words starting "S<n> " (SC-3's shape: word0..word100 repeating). */
export function sectionDoc(n: number, words: number): unknown {
  const parts = [`S${n}`];
  for (let i = 1; i < words; i++) parts.push(`word${i % 101}`);
  return { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: parts.join(" ") }] }] };
}

export function sections(count: number, words: number, override: Record<number, unknown> = {}): TrialSection[] {
  return Array.from({ length: count }, (_, i) => ({ id: `s${i + 1}`, content: override[i + 1] ?? sectionDoc(i + 1, words) }));
}

/** Collects page errors and console errors; the caller asserts the list is empty at the end. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  return errors;
}

/** Opens the harness with `input` and waits until every first live body has reported ready. */
export async function openTrial(page: Page, input: TrialInput): Promise<void> {
  await page.addInitScript((value) => {
    (window as unknown as { __SC_TRIAL__: unknown }).__SC_TRIAL__ = value;
  }, input);
  await page.goto("/");
  await page.waitForFunction(() => {
    const t = (window as unknown as { __scTrial?: { live: () => string[]; log: string[] } }).__scTrial;
    if (!t) return false;
    const live = t.live();
    return live.length > 0 && live.every((id) => t.log.some((line) => line.startsWith(`ready:${id}:`)));
  }, undefined, { timeout: 60_000 });
}

type Trial = {
  edits: Record<string, number>;
  log: string[];
  live: () => string[];
  maxLive: number;
  parked: () => number;
  force: (ids: string[] | null) => void;
  replace: (id: string, content: unknown) => void;
  info: (id: string) => {
    instance: string; schema: number; mount: number; attached: boolean; text: string; selection: [number, number]; end: number; json: string;
  } | null;
  bounce: (id: string, away: string[], back: string[], delay: number) => void;
  moveImage: (id: string) => boolean;
  dispose: () => void;
};

export async function bounce(page: Page, id: string, away: string[], back: string[], delay: number): Promise<void> {
  await page.evaluate(([i, a, b, d]) => (window as unknown as { __scTrial: Trial }).__scTrial.bounce(i as string, a as string[], b as string[], d as number), [id, away, back, delay] as const);
}

export async function moveImage(page: Page, id: string): Promise<boolean> {
  return page.evaluate((i) => (window as unknown as { __scTrial: Trial }).__scTrial.moveImage(i), id);
}

export async function dispose(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as { __scTrial: Trial }).__scTrial.dispose());
}

export async function trialLog(page: Page): Promise<string[]> {
  return page.evaluate(() => [...(window as unknown as { __scTrial: Trial }).__scTrial.log]);
}

export async function trialEdits(page: Page): Promise<Record<string, number>> {
  return page.evaluate(() => ({ ...(window as unknown as { __scTrial: Trial }).__scTrial.edits }));
}

export async function liveIds(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __scTrial: Trial }).__scTrial.live());
}

export async function maxLive(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __scTrial: Trial }).__scTrial.maxLive);
}

export async function info(page: Page, id: string) {
  return page.evaluate((s) => (window as unknown as { __scTrial: Trial }).__scTrial.info(s), id);
}

/** Holds the live set at exactly `ids` (plus any protected body), or lets the window decide again (null). */
export async function force(page: Page, ids: string[] | null): Promise<void> {
  await page.evaluate((list) => (window as unknown as { __scTrial: Trial }).__scTrial.force(list), ids);
}

export async function replaceContent(page: Page, id: string, content: unknown): Promise<void> {
  await page.evaluate(([s, c]) => (window as unknown as { __scTrial: Trial }).__scTrial.replace(s as string, c), [id, content] as const);
}

/** The body of a section, by its accessible name. */
export function body(page: Page, id: string) {
  return page.locator(`.section-slot[data-entry="${id}"] .writing-surface`);
}

/** Clicks the end of a section's last line, moves the caret to the end of the section, and waits until the
 *  editor's own selection is there (the editor has read the click). */
export async function caretAtEnd(page: Page, id: string): Promise<void> {
  // The last character's own box (a section's one paragraph can be pages tall): scroll it to the middle, click just after it.
  const point = await page.evaluate((s) => {
    const surface = document.querySelector(`.section-slot[data-entry="${s}"] .writing-surface`)!;
    const walker = document.createTreeWalker(surface, NodeFilter.SHOW_TEXT);
    let last: Text | null = null;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if ((n as Text).data.trim()) last = n as Text;
    const range = document.createRange();
    const rectOf = () => {
      if (last) { range.setStart(last, Math.max(0, last.data.length - 1)); range.setEnd(last, last.data.length); return range.getBoundingClientRect(); }
      return surface.getBoundingClientRect();
    };
    const scroller = document.querySelector(".writer-scroll")!;
    const view = scroller.getBoundingClientRect();
    scroller.scrollTop += rectOf().top - (view.top + view.height / 2);
    const rect = rectOf();
    return { x: rect.right - 1, y: rect.top + rect.height / 2 };
  }, id);
  await page.waitForTimeout(50);
  await page.mouse.click(point.x, point.y);
  await page.keyboard.press("Meta+ArrowDown");
  await expect.poll(() => page.evaluate((s) => {
    const t = (window as unknown as { __scTrial: Trial }).__scTrial.info(s);
    const surface = document.querySelector(`.section-slot[data-entry="${s}"] .writing-surface`);
    const ok = !!t && !!surface && surface.contains(document.activeElement) && t.selection[0] === t.end && t.selection[1] === t.end;
    return ok ? "ok" : `active=${document.activeElement?.className} sel=${t?.selection} end=${t?.end}`;
  }, id)).toBe("ok");
}

/** Waits until a log line matching the pattern appears. */
export async function waitLog(page: Page, pattern: RegExp, timeout = 30_000): Promise<void> {
  await expect.poll(async () => (await trialLog(page)).some((line) => pattern.test(line)), { timeout }).toBe(true);
}
