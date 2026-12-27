import { expect, test, type Page } from "@playwright/test";
import { showTuckedSidebar } from "./helpers/settings";
import { COMMENT_KINDS, seedComments, type CommentKind, type SeededComments } from "./helpers/commentFixtures";
import { seedSections } from "./helpers/sectionScroll";
import { addSources, openResearch } from "./helpers/research";
import { create, frames, setPageView, setZoom } from "./pages-helpers";

type CommentViewHandle = {
  get(): { on: boolean; selectedId: string | null; showResolved: boolean; deletedOpen: boolean };
  setOn(on: boolean): void;
  select(id: string | null): void;
  setShowResolved(b: boolean): void;
};

async function setViewOn(page: Page, on = true) {
  await page.evaluate((value) => {
    (window as unknown as { __commentView: CommentViewHandle }).__commentView.setOn(value);
  }, on);
}

async function getView(page: Page) {
  return page.evaluate(() => (window as unknown as { __commentView: CommentViewHandle }).__commentView.get());
}

async function setShowResolved(page: Page, value: boolean) {
  await page.evaluate((v) => {
    (window as unknown as { __commentView: CommentViewHandle }).__commentView.setShowResolved(v);
  }, value);
}

async function seedAndShow(page: Page, kinds: CommentKind[] = COMMENT_KINDS, opts: { many?: number } = {}): Promise<SeededComments> {
  const seeded = await seedComments(page, kinds, opts);
  await setViewOn(page, true);
  return seeded;
}

const dashes = (page: Page) => page.locator(".comment-rail .spy-rail .spy-line");

async function openWithSources(page: Page, count: number) {
  await showTuckedSidebar(page);
  await openResearch(page);
  await addSources(page, count);
}

async function railMetrics(page: Page, railSelector: string) {
  return page.evaluate((sel) => {
    const rail = document.querySelector<HTMLElement>(sel);
    if (!rail) return null;
    const lines = [...rail.querySelectorAll<HTMLElement>(".spy-line")];
    const rects = lines.map((l) => l.getBoundingClientRect());
    const centers = rects.map((r) => r.top + r.height / 2);
    const pitches = centers.slice(1).map((c, i) => c - centers[i]);
    const scroller = document.querySelector<HTMLElement>(".writer-scroll");
    const scrollerRect = scroller ? scroller.getBoundingClientRect() : null;
    const paneRight = scroller && scrollerRect ? scrollerRect.left + scroller.clientWidth : 0;
    const edgeMain = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--edge-main")) || 24;
    const maxRight = rects.length ? Math.max(...rects.map((r) => r.right)) : 0;
    return {
      count: lines.length,
      full: rail.hasAttribute("data-full"),
      pitches,
      minPitch: pitches.length ? Math.min(...pitches) : 0,
      maxPitch: pitches.length ? Math.max(...pitches) : 0,
      paneRight,
      maxRight,
      inset: paneRight - maxRight,
      edgeMain,
      scrollHeight: rail.scrollHeight,
      clientHeight: rail.clientHeight,
    };
  }, railSelector);
}

test("comment rail: count, order, states, click, deleted dash, lost dash", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const seeded = await seedAndShow(page);

  // Unticked existing comments (attached, lost, section, ambiguous) + one last dash for both deleted sections.
  await expect(dashes(page)).toHaveCount(5);

  const last = dashes(page).last();
  await expect(last).toHaveAttribute("aria-label", "Go to comments from deleted sections (2)");
  await expect(last).toHaveAttribute("data-row-id", seeded.deleted!);

  // First comment is attached and in view ("open").
  const firstDash = dashes(page).first();
  await expect(firstDash).toHaveAttribute("data-row-id", seeded.attached!);
  await expect(firstDash).toHaveAttribute("data-state", "open");
  // Whole-section / lost / ambiguous / deleted are "idle".
  const lostDash = page.locator(`.comment-rail .spy-line[data-row-id="${seeded.lost!}"]`);
  await expect(lostDash).toHaveAttribute("data-state", "idle");

  await setShowResolved(page, true);
  await expect(dashes(page)).toHaveCount(6);
  await setShowResolved(page, false);
  await expect(dashes(page)).toHaveCount(5);

  // Lost comment dash leaves editor selection unchanged and shows no notice (checked before any jump notice).
  const editorBox = page.getByRole("textbox", { name: "Writing editor", exact: true }).first();
  await editorBox.evaluate((el) => {
    (el as HTMLElement & { editor?: { commands: { setTextSelection(at: number): void } } }).editor?.commands.setTextSelection(5);
  });
  await frames(page, 2);
  const readSel = () => page.evaluate(() => {
    const el = document.querySelector(".ProseMirror") as { editor?: { state: { selection: { from: number; to: number } } } };
    const sel = el.editor?.state.selection;
    return sel ? { from: sel.from, to: sel.to } : null;
  });
  const selBefore = await readSel();
  expect(selBefore).toEqual({ from: 5, to: 5 });
  await lostDash.click();
  await frames(page, 2);
  const selAfter = await readSel();
  expect(selAfter).toEqual(selBefore);
  expect(await getView(page)).toMatchObject({ selectedId: seeded.lost });
  await expect(page.locator('[role="status"]').filter({ hasText: /Opened|Attach/ })).toHaveCount(0);

  for (let i = 0; i < 5; i++) {
    const dash = dashes(page).nth(i);
    await dash.click();
    await expect(dash).toHaveAttribute("data-state", "active");
  }

  await last.click();
  expect(await getView(page)).toMatchObject({ deletedOpen: true, selectedId: seeded.deleted });

  await firstDash.click();
  await expect(firstDash).toHaveAttribute("data-state", "active");
  await expect(page.locator('[role="status"]').filter({ hasText: "Opened commented passage." })).toBeVisible();
});

test("comment rail: hover card appears on first frame, styled and bounded; sidebar rail has none", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const seeded = await seedAndShow(page);
  await expect(dashes(page)).toHaveCount(5);

  await frames(page, 2);

  // Verify the tip shows on the very first frame of pointer hover (no 500 ms wait).
  const firstDash = dashes(page).first();
  const dashBox = (await firstDash.boundingBox())!;
  const before = Date.now();
  await page.mouse.move(dashBox.x + dashBox.width / 2, dashBox.y + dashBox.height / 2);
  const shown = await page.evaluate(() => new Promise<{ found: boolean; rect: DOMRect | null; bg: string; shadow: string; maxWidth: string; quoteWeight: string; quoteEllipsis: string }>((resolve) => {
    requestAnimationFrame(() => {
      const tip = document.querySelector<HTMLElement>('.comment-rail-tip[role="tooltip"]');
      const quote = tip?.querySelector<HTMLElement>(".comment-rail-quote");
      const cs = tip ? getComputedStyle(tip) : null;
      const qcs = quote ? getComputedStyle(quote) : null;
      resolve({
        found: !!tip,
        rect: tip ? tip.getBoundingClientRect() : null,
        bg: cs?.backgroundColor ?? "",
        shadow: cs?.boxShadow ?? "",
        maxWidth: cs?.maxWidth ?? "",
        quoteWeight: qcs?.fontWeight ?? "",
        quoteEllipsis: qcs?.textOverflow ?? "",
      });
    });
  }));
  expect(Date.now() - before).toBeLessThan(400);
  expect(shown.found).toBe(true);
  expect(shown.rect!.left).toBeGreaterThanOrEqual(0);
  expect(shown.rect!.right).toBeLessThanOrEqual(1440);
  expect(shown.rect!.top).toBeGreaterThanOrEqual(0);
  expect(shown.rect!.bottom).toBeLessThanOrEqual(900);
  expect(shown.maxWidth).toBe("320px");
  expect(shown.shadow).not.toBe("none");
  expect(shown.quoteWeight).toBe("600");
  expect(shown.quoteEllipsis).toBe("ellipsis");

  await page.mouse.move(20, 20);
  await expect(page.locator(".comment-rail-tip")).toHaveCount(0);

  await dashes(page).last().hover();
  await expect(page.locator(".comment-rail-quote")).toHaveText("From deleted sections (2)");
  await page.mouse.move(20, 20);
  await expect(page.locator(".comment-rail-tip")).toHaveCount(0);

  await firstDash.focus();
  await page.keyboard.press("ArrowDown");
  const focused = page.locator(".comment-rail .spy-line:focus");
  await expect(focused).toHaveCount(1);
  const tipId = await focused.getAttribute("aria-describedby");
  await expect(page.locator(`[id="${tipId}"]`)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".comment-rail-tip")).toHaveCount(0);

  await page.locator(`.comment-rail .spy-line[data-row-id="${seeded.lost!}"]`).hover();
  await expect(page.locator(".comment-rail-tip")).toBeVisible();
  await page.locator(".writer-scroll").evaluate((el) => { el.scrollTop = 20; });
  await expect(page.locator(".comment-rail-tip")).toHaveCount(0);

  await showTuckedSidebar(page);
  const sidebarDash = page.locator(".sidebar .spy-rail .spy-line").first();
  await sidebarDash.hover();
  await page.waitForTimeout(100);
  await expect(page.locator(".comment-rail-tip")).toHaveCount(0);
});

test("comment rail: 400 comments at 850x600 scroll and keep pitch; last reachable by key", async ({ page }) => {
  await page.setViewportSize({ width: 850, height: 600 });
  await seedAndShow(page, COMMENT_KINDS, { many: 400 });
  await setZoom(page, 50);
  await expect(dashes(page)).toHaveCount(405);
  await frames(page, 2);

  const metrics = await railMetrics(page, ".comment-rail .spy-rail");
  expect(metrics).not.toBeNull();
  expect(metrics!.full).toBe(true);
  expect(metrics!.minPitch).toBeGreaterThanOrEqual(11);
  expect(metrics!.maxPitch).toBeLessThanOrEqual(13);
  expect(metrics!.scrollHeight).toBeGreaterThan(metrics!.clientHeight);

  const first = dashes(page).first();
  const last = dashes(page).last();
  await first.click();
  await expect(first).toHaveAttribute("data-state", "active");
  await last.click();
  await expect(last).toHaveAttribute("data-state", "active");

  await page.locator(".comment-rail .spy-rail").evaluate((el) => { el.scrollTop = 0; });
  await first.focus();
  await page.keyboard.press("End");
  await expect(last).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(last).toHaveAttribute("data-state", "active");
  const inView = await page.evaluate(() => {
    const rail = document.querySelector<HTMLElement>(".comment-rail .spy-rail")!;
    const active = rail.querySelector<HTMLElement>('.spy-line[data-state="active"]')!;
    const r = active.getBoundingClientRect();
    const b = rail.getBoundingClientRect();
    return r.top >= b.top && r.bottom <= b.bottom;
  });
  expect(inView).toBe(true);
});

test("full rail switched on: Research 60 sources scrolls at 12 px pitch; 12 sources and sidebar 60 unchanged", async ({ page }) => {
  await page.setViewportSize({ width: 850, height: 600 });
  await create(page, "Research full rail");
  await setPageView(page, false);
  await openWithSources(page, 60);
  await expect(page.locator(".research-rail .spy-rail .spy-line")).toHaveCount(60);
  await frames(page, 2);

  const m60 = await railMetrics(page, ".research-rail .spy-rail");
  expect(m60!.full).toBe(true);
  expect(m60!.minPitch).toBeGreaterThanOrEqual(11);
  expect(m60!.maxPitch).toBeLessThanOrEqual(13);
  expect(m60!.scrollHeight).toBeGreaterThan(m60!.clientHeight);

  const activeInView = await page.evaluate(() => {
    const rail = document.querySelector<HTMLElement>(".research-rail .spy-rail")!;
    const active = rail.querySelector<HTMLElement>('.spy-line[data-state="active"]')!;
    const r = active.getBoundingClientRect();
    const b = rail.getBoundingClientRect();
    return r.top >= b.top - 1 && r.bottom <= b.bottom + 1;
  });
  expect(activeInView).toBe(true);

  await create(page, "Research 12");
  await setPageView(page, false);
  await openWithSources(page, 12);
  await expect(page.locator(".research-rail .spy-rail .spy-line")).toHaveCount(12);
  await frames(page, 2);
  const m12 = await railMetrics(page, ".research-rail .spy-rail");
  expect(m12!.full).toBe(false);
  expect(m12!.minPitch).toBeGreaterThanOrEqual(11);

  await seedSections(page, { count: 60 });
  await showTuckedSidebar(page);
  await expect(page.locator('.sidebar-group[data-group="manuscript"] .spy-rail .spy-line')).toHaveCount(60);
  const msb = await railMetrics(page, '.sidebar-group[data-group="manuscript"] .spy-rail');
  expect(msb!.full).toBe(false);
});

test("comment rail: 1135px at 100% never touches words; a split pane at its floor has no rail and goToComment still works", async ({ page }) => {
  await page.setViewportSize({ width: 1135, height: 900 });
  const seeded = await seedAndShow(page);
  await setZoom(page, 100);
  await expect(dashes(page)).toHaveCount(5);
  await frames(page, 2);

  const clearance = await page.evaluate(() => {
    const lines = [...document.querySelectorAll<HTMLElement>(".comment-rail .spy-line")];
    const surfaces = [...document.querySelectorAll<HTMLElement>(".writing-surface")];
    const maxWordsRight = Math.max(...surfaces.map((s) => s.getBoundingClientRect().right));
    const minLineLeft = Math.min(...lines.map((l) => l.getBoundingClientRect().left));
    return minLineLeft - maxWordsRight;
  });
  expect(clearance).toBeGreaterThanOrEqual(0);

  await showTuckedSidebar(page);
  await page.locator('.sidebar-group[data-group="manuscript"] .entry-row .entry-main').nth(1).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);

  // Open Research and narrow viewport to 850x600 so dragging the divider pushes the right pane near its 112 px floor.
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.setViewportSize({ width: 850, height: 600 });
  await frames(page, 2);
  const divider = page.getByRole("separator", { name: "Resize split view" });
  const box = (await divider.boundingBox())!;
  const paneRight = await page.evaluate(() => document.querySelectorAll(".split-pane")[1].getBoundingClientRect().right);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(paneRight - 10, box.y + box.height / 2, { steps: 10 });
  await page.mouse.up();
  await frames(page, 2);

  const paneInfo = await page.evaluate(() => {
    const panes = [...document.querySelectorAll<HTMLElement>(".split-pane")];
    return panes.map((p) => {
      const scroller = p.querySelector<HTMLElement>(".writer-scroll");
      const surfaces = [...p.querySelectorAll<HTMLElement>(".writing-surface")];
      const paneRight = scroller ? scroller.getBoundingClientRect().left + scroller.clientWidth : 0;
      const wordsRight = surfaces.length ? Math.max(...surfaces.map((s) => s.getBoundingClientRect().right)) : 0;
      return {
        width: Math.round(p.getBoundingClientRect().width),
        strip: Math.round(paneRight - wordsRight),
        railCount: p.querySelectorAll(".comment-rail").length,
      };
    });
  });
  const narrowPane = paneInfo.find((p) => p.width <= 160);
  expect(narrowPane).toBeDefined();
  expect(narrowPane!.railCount).toBe(0);

  await page.getByRole("button", { name: "Close research", exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await frames(page, 2);
  const wideRail = page.locator(".split-pane .comment-rail .spy-line").first();
  await expect(wideRail).toBeVisible();
  await wideRail.click();
  expect(await getView(page)).toMatchObject({ selectedId: seeded.attached });
});

/** The rail keeps its inset and its 12 px pitch in both window sizes. */
async function expectEdgeInset(page: Page, label: number) {
  for (const [w, h] of [[1440, 900], [2560, 1440]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await frames(page, 2);
    const m = await railMetrics(page, ".comment-rail .spy-rail");
    expect(Math.abs(m!.inset - m!.edgeMain), `inset ${label} ${w}x${h}`).toBeLessThanOrEqual(1);
    expect(m!.minPitch, `minPitch ${label} ${w}x${h}`).toBeGreaterThanOrEqual(11);
    expect(m!.maxPitch, `maxPitch ${label} ${w}x${h}`).toBeLessThanOrEqual(13);
  }
}

test("comment rail: edge inset and pitch with 12 comments, with and without panels", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedAndShow(page, ["attached"], { many: 11 });
  await setZoom(page, 100);
  await expect(dashes(page)).toHaveCount(12);
  await frames(page, 2);

  const base = await railMetrics(page, ".comment-rail .spy-rail");
  expect(Math.abs(base!.inset - base!.edgeMain)).toBeLessThanOrEqual(1);

  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await frames(page, 2);
  const withResearch = await railMetrics(page, ".comment-rail .spy-rail");
  expect(Math.abs(withResearch!.inset - withResearch!.edgeMain)).toBeLessThanOrEqual(1);

  await page.getByRole("button", { name: "Close research", exact: true }).click();
  await frames(page, 2);
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).first().click();
  await frames(page, 2);
  const withHistory = await railMetrics(page, ".comment-rail .spy-rail");
  expect(Math.abs(withHistory!.inset - withHistory!.edgeMain)).toBeLessThanOrEqual(1);
  await page.getByRole("button", { name: "Close snapshots & history", exact: true }).click();
  await frames(page, 2);

  await expectEdgeInset(page, 12);
});

test("comment rail: edge inset and pitch with 60 comments", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedAndShow(page, ["attached"], { many: 59 });
  await setZoom(page, 100);
  await expect(dashes(page)).toHaveCount(60);

  await expectEdgeInset(page, 60);
});

const card = (page: Page) => page.locator(".comment-rail-tip");
const dashOf = (page: Page, id: string) => page.locator(`.comment-rail .spy-line[data-row-id="${id}"]`);
/** Changes the seeded comments where they are stored, and opens the project again with comment view on. */
async function rewrite(page: Page, change: "long" | "no anchor", id: string) {
  await page.evaluate(([how, at]) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const comment = project.annotations.find((a: { id: string }) => a.id === at);
    if (how === "long") comment.text = "argument needs more evidence ".repeat(100);
    else delete comment.anchor;
    localStorage.setItem(key, JSON.stringify(project));
  }, [change, id] as const);
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true }).first()).toBeVisible();
  await setViewOn(page);
}

test("comment rail: a scroll asks for no words' place", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedAndShow(page, COMMENT_KINDS, { many: 40 });
  await expect(dashes(page)).toHaveCount(45);
  await frames(page, 2);
  const asked = () => page.evaluate(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const view = (document.querySelector(".ProseMirror") as unknown as { editor: { view: { coordsAtPos(at: number, side?: number): unknown } } }).editor.view;
    const scroller = document.querySelector(".writer-scroll")!;
    const own = view.coordsAtPos;
    let count = 0;
    view.coordsAtPos = function (...args) { count++; return own.apply(this, args); };
    for (let i = 1; i <= 10; i++) { scroller.scrollTop = i * 20; await frame(); await frame(); }
    view.coordsAtPos = own;
    const moved = scroller.scrollTop;
    scroller.scrollTop = 0;
    await frame();
    return { count, moved };
  });
  const withRail = await asked();
  expect(withRail.moved).toBeGreaterThan(100);
  await setViewOn(page, false);
  await expect(dashes(page)).toHaveCount(0);
  // The writer itself asks for a few places as it scrolls; 41 comments add none.
  expect(withRail.count).toBeLessThan((await asked()).count + 41);
});

test("comment rail: the card stands left of the rail, inside the window, and follows the keys", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 600 });
  const seeded = await seedAndShow(page, COMMENT_KINDS, { many: 80 });
  await rewrite(page, "long", seeded.attached!);
  await expect(dashes(page)).toHaveCount(85);
  await dashes(page).first().focus();
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("ArrowDown");
    await frames(page, 2);
    const at = await page.evaluate(() => {
      const line = document.activeElement as HTMLElement;
      const box = document.querySelector(".comment-rail-tip")?.getBoundingClientRect();
      const dash = line.getBoundingClientRect();
      return box && { described: line.hasAttribute("aria-describedby"), clear: dash.right - line.offsetWidth - box.right, off: Math.abs(box.top + box.bottom - dash.top - dash.bottom) / 2, top: box.top, bottom: box.bottom };
    });
    expect(at, `press ${i + 1}`).toBeTruthy();
    expect(at!.described, `press ${i + 1}`).toBe(true);
    expect(at!.clear, `press ${i + 1}`).toBeGreaterThanOrEqual(8);
    if (at!.top > 13 && at!.bottom < 587) expect(at!.off, `press ${i + 1}`).toBeLessThanOrEqual(1);
  }
  // A comment of 400 words: the card shows its start and stays in the window.
  await page.locator(".comment-rail .spy-rail").evaluate((el) => { el.scrollTop = 0; });
  await frames(page, 2);
  await dashOf(page, seeded.attached!).hover();
  await expect(card(page)).toContainText("argument needs");
  const box = (await card(page).boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(600);
});

test("comment rail: Enter on a comment of another section keeps the keyboard on its dash", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const seeded = await seedAndShow(page);
  await showTuckedSidebar(page);
  await page.locator('.sidebar-group[data-group="manuscript"] .entry-row .entry-main').nth(1).click();
  for (const id of [seeded.lost!, seeded.section!]) {
    await dashOf(page, id).focus();
    await page.keyboard.press("Enter");
    await frames(page, 2);
    await expect(dashOf(page, id)).toBeFocused();
  }
});

test("comment rail: a pointer resting on a dash leaves Escape to Find", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedAndShow(page);
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).first().click();
  await dashes(page).nth(2).hover();
  await expect(card(page)).toBeVisible();
  await page.keyboard.press("ControlOrMeta+f");
  await expect(page.locator(".find-bar")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".find-bar")).toHaveCount(0);
  await expect(card(page)).toHaveCount(0);
});
