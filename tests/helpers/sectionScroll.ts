import { expect, type Page } from "@playwright/test";
import { textPdf } from "../../src/research/pdf/testPdfs";
import { create } from "../pages-helpers";
import { editorCaughtUp } from "../editor-sync";
import { enterSource, openResearch } from "./research";

export type SeedSectionsInput = {
  count: number;
  scroll?: unknown;
  blocks?: (i: number) => unknown[];
  customHeader?: boolean;
  fragments?: number;
};

export type WriteRecord = {
  key: string;
  at: number;
};

/**
 * Installs a localStorage write spy before navigation that records every
 * `setItem` and `removeItem` call (even when the same bytes are written) into
 * `window.__writes` as `{ key, at }`, `at` being the page's `performance.now()`.
 *
 * The list is per document: every load (a reload included) starts a new, empty
 * list on a new clock, so writes are counted per document, never across reloads.
 * Call it before the first `page.goto`. `seedSections` clears the list once the
 * seeded project shows and saving is idle, so a test starts from zero.
 */
export async function watchWrites(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const win = window as unknown as { __writes?: { key: string; at: number }[]; __writesInstalled?: boolean };
    if (win.__writesInstalled) return;
    win.__writesInstalled = true;
    win.__writes = [];
    const origSet = Storage.prototype.setItem;
    const origRemove = Storage.prototype.removeItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      win.__writes!.push({ key, at: performance.now() });
      return origSet.call(this, key, value);
    };
    Storage.prototype.removeItem = function (key: string) {
      win.__writes!.push({ key, at: performance.now() });
      return origRemove.call(this, key);
    };
  });
}

/** A mark for `writesSince`: the current document's `performance.now()`. */
export async function writeMark(page: Page): Promise<number> {
  return page.evaluate(() => performance.now());
}

/**
 * The writes of the current document recorded after `mark`, a time on this
 * document's clock (from `writeMark`; 0 for every write since the list was last
 * cleared). A mark taken before a reload means nothing after it.
 */
export async function writesSince(page: Page, mark: number): Promise<WriteRecord[]> {
  return page.evaluate(
    (m) => ((window as unknown as { __writes?: WriteRecord[] }).__writes ?? []).filter((w) => w.at > m),
    mark,
  );
}

/** Waits until no write has come for `quiet` ms (the save queue writes within 250 ms of an edit, 2 s at most). */
export async function settle(page: Page, quiet = 2_500) {
  await expect
    .poll(() => page.evaluate((q) => {
      const writes = (window as unknown as { __writes?: { at: number }[] }).__writes ?? [];
      return performance.now() - (writes.at(-1)?.at ?? 0) >= q;
    }, quiet), { timeout: 30_000, intervals: [250] })
    .toBe(true);
}

/**
 * Sorts a written key (browser preview): "project" for the project itself
 * (`folio.preview.project.<id>`), "journal" for its history and snapshots
 * (`folio.preview.history.<id>`, `folio.preview.snapshots.<id>`), and "ui" for
 * everything else (tabs, last project, preferences, the library ...).
 */
export function writeKind(key: string): "project" | "journal" | "ui" {
  if (key.startsWith("folio.preview.project.")) return "project";
  if (key.startsWith("folio.preview.history.") || key.startsWith("folio.preview.snapshots.")) return "journal";
  return "ui";
}

/**
 * Seeds a preview project with `count` sections ("Section 1"...) with distinct text,
 * optional custom header and fragments, and `writing.scrollThroughSections = input.scroll`
 * only when `scroll` is provided; reloads and waits for the editor. Returns section ids.
 * When `watchWrites` is installed, `window.__writes` is cleared once the editor shows,
 * the save mark reads "Saved" and no write has come for 500 ms.
 */
export async function seedSections(page: Page, input: SeedSectionsInput): Promise<string[]> {
  await create(page, "Scroll trial");

  // A function cannot cross into the page: build each section's blocks here.
  const prebuilt = input.blocks ? Array.from({ length: input.count }, (_, i) => input.blocks!(i)) : undefined;
  const ids = await page.evaluate((cfg) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const now = new Date().toISOString();
    const sections: unknown[] = [];
    const order: string[] = [];
    const outIds: string[] = [];
    const groupId = cfg.customHeader ? "grp-custom-1" : undefined;

    for (let i = 0; i < cfg.count; i++) {
      const id = `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`; // entry ids must be UUIDs
      outIds.push(id);
      order.push(id);
      const blocks = cfg.prebuilt
        ? cfg.prebuilt[i]
        : [{ type: "paragraph", content: [{ type: "text", text: `Section ${i + 1} body text.` }] }];
      const text = (blocks as { content?: { text?: string }[] }[])
        .map((b) => (b.content ?? []).map((c) => c.text ?? "").join(""))
        .join("\n");
      sections.push({
        id,
        kind: "section",
        title: `Section ${i + 1}`,
        text,
        content: { type: "doc", content: blocks },
        updatedAt: now,
        origin: null,
        ...(groupId && i >= Math.floor(cfg.count / 2) ? { group: groupId } : {}),
      });
    }

    const frags: unknown[] = [];
    for (let f = 0; f < (cfg.fragments ?? 0); f++) {
      const fid = `00000000-0000-4000-9000-${String(f + 1).padStart(12, "0")}`;
      frags.push({
        id: fid,
        kind: "fragment",
        title: `Fragment ${f + 1}`,
        text: `Fragment ${f + 1} text.`,
        content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: `Fragment ${f + 1} text.` }] }] },
        updatedAt: now,
        origin: null,
      });
    }

    p.entries = [...sections, ...frags];
    p.order = order;
    if (groupId) {
      p.groups = [{ id: groupId, title: "Part Two" }];
    }
    if ("scroll" in cfg && cfg.scroll !== undefined) {
      p.settings = { ...(p.settings ?? {}), "writing.scrollThroughSections": cfg.scroll };
    }
    delete p.sidebarHidden; // a new project starts with the Contents row off
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", p.id);
    localStorage.setItem("personal-word.prose-check", "false");
    return outIds;
  }, { count: input.count, scroll: input.scroll, customHeader: input.customHeader, fragments: input.fragments, prebuilt });

  await page.reload();
  const editorBox = page.getByRole("textbox", { name: /Writing editor/ }).first();
  // A very large project restores its tab but may land on the Projects page: open the tab.
  if (!(await editorBox.waitFor({ state: "visible", timeout: 15_000 }).then(() => true, () => false))) {
    await page.getByRole("navigation", { name: "Open projects" }).getByRole("button", { name: "Scroll trial", exact: true }).click();
  }
  await expect(editorBox).toBeVisible({ timeout: 90_000 });

  // Reset the write marks after seeding, once saving is idle (only when watchWrites is installed).
  if (await page.evaluate(() => Boolean((window as unknown as { __writesInstalled?: boolean }).__writesInstalled))) {
    await expect(page.locator(".save-status.saved")).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const writes = (window as unknown as { __writes: { at: number }[] }).__writes;
            const last = writes.length ? writes[writes.length - 1].at : 0;
            return performance.now() - last >= 500;
          }),
        { timeout: 30_000, intervals: [100] },
      )
      .toBe(true);
    await page.evaluate(() => {
      (window as unknown as { __writes: unknown[] }).__writes.length = 0;
    });
  }
  return ids;
}

/** Layout, page breaks and any hold have finished: the scroll position and the paper have been still for 12 frames. */
export const settlePanes = (page: Page) => page.evaluate(() => new Promise<void>((resolve) => {
  let last = "";
  let still = 0;
  let frames = 0;
  const step = () => {
    const now = [...document.querySelectorAll<HTMLElement>(".writer-scroll")]
      .map((sc) => `${sc.scrollTop} ${sc.scrollHeight} ${sc.clientWidth} ${sc.querySelector(".editor-paper")?.getBoundingClientRect().width}`).join();
    still = now === last ? still + 1 : 0;
    last = now;
    if (still >= 12 || ++frames > 600) resolve();
    else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}));

const VOLATILE = /^(ProseMirror-focused|focus-visible|is-hover|is-revealed)$/;

/** Every element under `.writer`, depth first: tag, classes, aria-label (the off specs compare it). */
export async function fingerprint(page: Page): Promise<string[]> {
  return page.locator(".writer").first().evaluate((root, volatile) => {
    const skip = new RegExp(volatile);
    const out: string[] = [];
    const walk = (el: Element, depth: number) => {
      const classes = [...el.classList].filter((c) => !skip.test(c)).sort().join(".");
      const label = el.getAttribute("aria-label");
      out.push(`${depth} ${el.tagName.toLowerCase()}${classes ? "." + classes : ""}${label ? ` [${label}]` : ""}`);
      for (const child of el.children) walk(child, depth + 1);
    };
    walk(root, 0);
    return out;
  }, VOLATILE.source);
}

/** A short, stable digest of the fingerprint (FNV-1a, 32 bit), so the constant stays one line. */
export function digest(lines: string[]): string {
  let h = 0x811c9dc5;
  for (const ch of lines.join("\n")) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${lines.length}:${h.toString(16)}`;
}

/** The ordinary writer's tree (Chromium preview, default window). */
export const RECORDED = "169:c8c18497";

export type Layout = "pages" | "continuous";

/** Stores the project's page layout (Letter paper unless it has its own); no reload. */
export const storeLayout = (page: Page, mode: Layout, zoom = 100) =>
  page.evaluate(([mode, zoom]) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const proj = JSON.parse(localStorage.getItem(key)!);
    proj.pageLayout = { paper: "letter", margin: 96, ...(proj.pageLayout ?? {}), zoom, mode };
    localStorage.setItem(key, JSON.stringify(proj));
  }, [mode, zoom] as const);

/**
 * Waits until the writing scroller has not moved for `still` frames (240 frames at most). page.evaluate, never a
 * locator's: that loads Playwright's own script into the page's heap (tests/sc-scale.spec.ts).
 */
export const scrollStill = (page: Page, still: number) =>
  page.evaluate((still) => new Promise<void>((done) => {
    const el = document.querySelector(".section-scroll")!.closest(".writer-scroll")!;
    let last = el.scrollTop;
    let same = 0;
    let left = 240;
    const step = () => {
      same = el.scrollTop === last ? same + 1 : 0;
      last = el.scrollTop;
      left -= 1;
      if (same >= still || left <= 0) done();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }), still);

/** Continuous view through the stored layout and a reload; page view is what a new project has. */
export async function setLayout(page: Page, layout: Layout) {
  if (layout === "pages") return;
  await storeLayout(page, layout);
  await page.reload();
  await expect(page.getByRole("textbox", { name: /Writing editor/ }).first()).toBeVisible({ timeout: 60_000 });
}

/** Waits until the scroller's place, its height and the number of live editors have not changed for 10 frames. */
export async function settleView(page: Page) {
  await page.evaluate(() => new Promise<void>((done) => {
    const scroller = document.querySelector(".writer-scroll")!;
    let last = "";
    let still = 0;
    const started = performance.now();
    const tick = () => {
      const now = `${scroller.scrollTop}:${scroller.scrollHeight}:${document.querySelectorAll(".section-slot .ProseMirror").length}`;
      still = now === last ? still + 1 : 0;
      last = now;
      if (still >= 10 || performance.now() - started > 8_000) done();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
}

/** Saved, and nothing written for 750 ms (needs `watchWrites`). */
export async function waitForSave(page: Page) {
  await expect(page.locator(".save-status.saved")).toBeVisible({ timeout: 30000 });
  await settle(page, 750);
}

/** Wheels until Section 7 covers the view's middle and the title names Section 6. */
export async function scrollToSix(page: Page) {
  const scroller = page.locator(".writer-scroll");
  const box = await scroller.boundingBox();
  if (!box) throw new Error("No writing scroller");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(async () => {
    // Resizing and mounting nearby bodies can change their measured heights on the next frame.
    const target = await scroller.evaluate((el) => {
      const seven = el.querySelector<HTMLElement>('.section-slot[data-entry$="000000000007"]')!;
      return (seven.getBoundingClientRect().top - el.getBoundingClientRect().top) / el.clientHeight;
    });
    if (target > 1 / 3 && target < 1 / 2) return true;
    const delta = await scroller.evaluate((el) => {
      const seven = el.querySelector<HTMLElement>('.section-slot[data-entry$="000000000007"]')!;
      return seven.getBoundingClientRect().top - el.getBoundingClientRect().top - el.clientHeight * 0.43;
    });
    await page.mouse.wheel(0, delta);
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    return false;
  }, { timeout: 15000, intervals: [100, 200, 400] }).toBe(true);
  await expect(page.locator(".breadcrumb-title")).toHaveText("Section 6");
}

/** A hand-entered source with a PDF, opened beside the writing. */
export async function besidePdf(page: Page) {
  await openResearch(page);
  const source = await enterSource(page, "Source");
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: "source.pdf", mimeType: "application/pdf", buffer: Buffer.from(await textPdf([["Source PDF"]])),
  });
  await source.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await expect(source.getByText("source.pdf", { exact: true })).toBeVisible();
  await source.getByRole("button", { name: "Open beside" }).click();
  await expect(page.getByRole("region", { name: "PDF: source.pdf" })).toBeVisible();
}

type Stored = { id: string; title: string; settings?: Record<string, unknown> };
/** Every project in the preview's storage. */
export const storedProjects = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith("folio.preview.project."))
      .map((k) => JSON.parse(localStorage.getItem(k)!) as Stored),
  );

/** The section the top third of the writing names: the last one whose top is a third of the way down or higher. */
export const ruleSection = (page: Page) =>
  page.locator(".writer-scroll").evaluate((el) => {
    const slots = Array.from(el.querySelectorAll<HTMLElement>(".section-scroll > .section-slot"));
    const base = el.getBoundingClientRect().top;
    let index = 0;
    slots.forEach((s, k) => { if (s.getBoundingClientRect().top - base <= el.clientHeight / 3) index = k; });
    return `Section ${index + 1}`;
  });

/**
 * Page errors, edits a parked editor dropped, writes the app dropped as stale, dropped histories and held repairs it
 * could not compose, seen during a test: there must be none.
 */
export function watchProblems(page: Page): string[] {
  const seen: string[] = [];
  page.on("pageerror", (error) => seen.push(`page error: ${error.message}`));
  page.on("console", (message) => {
    const text = message.text();
    if (["An edit from a section editor out of view was dropped", "Stale write dropped", "Section history dropped", "Held repair not composed"].some((s) => text.includes(s)))
      seen.push(text);
  });
  return seen;
}

const slot = (page: Page, id: string) => page.locator(`.section-slot[data-entry="${id}"]`);
export const isLive = (page: Page, id: string) => slot(page, id).locator(".ProseMirror").count().then((n) => n === 1);
export const isPlaceholder = (page: Page, id: string) => slot(page, id).locator(".section-placeholder").count().then((n) => n === 1);
export const inView = (page: Page, id: string) =>
  page.evaluate((id) => {
    const sc = document.querySelector(".writer-scroll")!.getBoundingClientRect();
    const r = document.querySelector(`.section-slot[data-entry="${id}"]`)!.getBoundingClientRect();
    return r.bottom > sc.top + 40 && r.top < sc.bottom - 40;
  }, id);

/** Wheel steps of `dy` over the writing, a frame apart, until `done` holds (at most `max` steps). */
export async function wheelUntil(page: Page, dy: number, done: () => Promise<boolean>, what: string, max = 120) {
  const box = (await page.locator(".writer-scroll").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < max; i++) {
    if (await done()) return;
    await page.mouse.wheel(0, dy);
    await page.evaluate(() => new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next))));
  }
  expect(await done(), what).toBe(true);
}

/** Clicks at the end of the section's first line and waits until the editor has read the caret there. */
export async function caretAtEnd(page: Page, n: number) {
  const editor = page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true });
  const line = editor.locator("p").first();
  await line.scrollIntoViewIfNeeded();
  const box = (await line.boundingBox())!;
  await page.mouse.click(box.x + box.width - 4, box.y + box.height / 2);
  await editorCaughtUp(editor);
  const atEnd = await editor.evaluate((el) => {
    const view = (el as unknown as { editor: { view: { state: { selection: { head: number; $head: { end(): number } } } } } }).editor.view;
    return view.state.selection.head === view.state.selection.$head.end();
  });
  expect(atEnd, `the caret at the end of Section ${n}'s line`).toBe(true);
}
