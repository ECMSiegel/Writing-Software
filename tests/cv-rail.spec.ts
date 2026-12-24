import { expect, test, type Page } from "@playwright/test";
import { showTuckedSidebar } from "./helpers/settings";
import { COMMENT_KINDS, seedComments, type CommentKind, type SeededComments } from "./helpers/commentFixtures";
import { seedSections } from "./helpers/sectionScroll";
import { setPageView, setZoom } from "./pages-helpers";

const TAB = process.env.PW_BROWSER === "webkit" ? "Alt+Tab" : "Tab";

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

async function addSources(page: Page, count: number) {
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  const items = Array.from({ length: count }, (_, i) => ({
    id: `s${i}`,
    type: "book",
    title: `Source number ${i + 1}`,
    author: [{ family: `Author${i + 1}`, given: "A." }],
    publisher: "Press",
    "publisher-place": "Place",
    issued: { "date-parts": [[2000 + (i % 20)]] },
  }));
  await page.getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({
    name: "many.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(items)),
  });
  await page.getByRole("button", { name: "Add sources" }).click();
  await expect(page.locator("[data-research-row]")).toHaveCount(count);
}

async function createBlank(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true }).first()).toBeVisible();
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

async function waitTwoFrames(page: Page) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function waitForNoticeClear(page: Page) {
  await expect(page.locator('[role="status"]').filter({ hasText: /Opened|Reattach/ })).toHaveCount(0);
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

  // Show resolved adds the ticked comment.
  await setShowResolved(page, true);
  await expect(dashes(page)).toHaveCount(6);
  await setShowResolved(page, false);
  await expect(dashes(page)).toHaveCount(5);

  // Lost comment dash leaves editor selection unchanged and shows no notice (checked before any jump notice).
  const editorBox = page.getByRole("textbox", { name: "Writing editor", exact: true }).first();
  await editorBox.evaluate((el) => {
    (el as HTMLElement & { editor?: { commands: { setTextSelection(at: number): void } } }).editor?.commands.setTextSelection(5);
  });
  await waitTwoFrames(page);
  const readSel = () => page.evaluate(() => {
    const el = document.querySelector(".ProseMirror") as { editor?: { state: { selection: { from: number; to: number } } } };
    const sel = el.editor?.state.selection;
    return sel ? { from: sel.from, to: sel.to } : null;
  });
  const selBefore = await readSel();
  expect(selBefore).toEqual({ from: 5, to: 5 });
  await lostDash.click();
  await waitTwoFrames(page);
  const selAfter = await readSel();
  expect(selAfter).toEqual(selBefore);
  expect(await getView(page)).toMatchObject({ selectedId: seeded.lost });
  await waitForNoticeClear(page);

  // Clicking each dash sets data-state="active" on that dash.
  for (let i = 0; i < 5; i++) {
    const dash = dashes(page).nth(i);
    await dash.click();
    await expect(dash).toHaveAttribute("data-state", "active");
  }

  // Last dash sets deletedOpen and selects the first deleted comment.
  await last.click();
  expect(await getView(page)).toMatchObject({ deletedOpen: true, selectedId: seeded.deleted });

  // Clicking attached dash jumps to it (shows notice from commentJump).
  await firstDash.click();
  await expect(firstDash).toHaveAttribute("data-state", "active");
  await expect(page.locator('[role="status"]').filter({ hasText: "Opened commented passage." })).toBeVisible();
});

test("comment rail: hover card appears on first frame, styled and bounded; sidebar rail has none", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const seeded = await seedAndShow(page);
  await expect(dashes(page)).toHaveCount(5);

  // Wait for any previous animations / tips.
  await waitTwoFrames(page);

  // Verify the tip shows on the very first frame of pointer hover (no 500 ms wait).
  const firstDash = dashes(page).first();
  const dashBox = (await firstDash.boundingBox())!;
  const before = Date.now();
  await page.mouse.move(dashBox.x + dashBox.width / 2, dashBox.y + dashBox.height / 2);
  const shown = await page.evaluate(() => new Promise<{ found: boolean; elapsed: number; rect: DOMRect | null; bg: string; shadow: string; maxWidth: string; quoteWeight: string; quoteEllipsis: string }>((resolve) => {
    const t0 = performance.now();
    requestAnimationFrame(() => {
      const tip = document.querySelector<HTMLElement>('.comment-rail-tip[role="tooltip"]');
      const quote = tip?.querySelector<HTMLElement>(".comment-rail-quote");
      const cs = tip ? getComputedStyle(tip) : null;
      const qcs = quote ? getComputedStyle(quote) : null;
      resolve({
        found: !!tip,
        elapsed: performance.now() - t0,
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

  // Leaves when pointer leaves.
  await page.mouse.move(20, 20);
  await expect(page.locator(".comment-rail-tip")).toHaveCount(0);

  // Hover card on deleted dash names the count.
  await dashes(page).last().hover();
  await expect(page.locator(".comment-rail-quote")).toHaveText("From deleted sections (2)");
  await page.mouse.move(20, 20);
  await expect(page.locator(".comment-rail-tip")).toHaveCount(0);

  // Escape hides focused tip.
  await firstDash.focus();
  await page.keyboard.press("ArrowDown");
  const focused = page.locator(".comment-rail .spy-line:focus");
  await expect(focused).toHaveCount(1);
  const tipId = await focused.getAttribute("aria-describedby");
  await expect(page.locator(`[id="${tipId}"]`)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".comment-rail-tip")).toHaveCount(0);

  // Hover card shows on lost dash too and hides on scroll.
  await page.locator(`.comment-rail .spy-line[data-row-id="${seeded.lost!}"]`).hover();
  await expect(page.locator(".comment-rail-tip")).toBeVisible();
  await page.locator(".writer-scroll").evaluate((el) => { el.scrollTop = 20; });
  await expect(page.locator(".comment-rail-tip")).toHaveCount(0);

  // Sidebar rail has no comment-rail hover card.
  await showTuckedSidebar(page);
  const sidebarDash = page.locator(".sidebar .spy-rail .spy-line").first();
  await sidebarDash.hover();
  await page.waitForTimeout(100);
  await expect(page.locator(".comment-rail-tip")).toHaveCount(0);
});

test("comment rail: one Tab stop and Enter selects", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const seeded = await seedAndShow(page);
  await expect(dashes(page)).toHaveCount(5);

  // Click on the rail container area? Focus first dash then press TAB to confirm only one Tab stop leaves the rail.
  const first = dashes(page).first();
  await first.focus();
  await expect(first).toBeFocused();
  // ArrowDown moves to the second dash.
  await page.keyboard.press("ArrowDown");
  const second = dashes(page).nth(1);
  await expect(second).toBeFocused();
  // Enter selects that dash.
  await page.keyboard.press("Enter");
  await expect(second).toHaveAttribute("data-state", "active");
  expect(await getView(page)).toMatchObject({ selectedId: seeded.lost });

  // Pressing Tab moves focus OUT of the comment rail in a single press.
  await page.keyboard.press(TAB);
  const insideRail = await page.evaluate(() => !!document.activeElement?.closest(".comment-rail"));
  expect(insideRail).toBe(false);
});

test("comment rail: 400 comments at 850x600 scroll and keep pitch; last reachable by key", async ({ page }) => {
  await page.setViewportSize({ width: 850, height: 600 });
  await seedAndShow(page, COMMENT_KINDS, { many: 400 });
  await setZoom(page, 50);
  await expect(dashes(page)).toHaveCount(405);
  await waitTwoFrames(page);

  const metrics = await railMetrics(page, ".comment-rail .spy-rail");
  expect(metrics).not.toBeNull();
  expect(metrics!.full).toBe(true);
  expect(metrics!.minPitch).toBeGreaterThanOrEqual(11);
  expect(metrics!.maxPitch).toBeLessThanOrEqual(13);
  expect(metrics!.scrollHeight).toBeGreaterThan(metrics!.clientHeight);

  // First and last dash can both be reached and clicked.
  const first = dashes(page).first();
  const last = dashes(page).last();
  await first.click();
  await expect(first).toHaveAttribute("data-state", "active");
  await last.click();
  await expect(last).toHaveAttribute("data-state", "active");

  // Scroll rail back to top, then choose last by key (End + Enter) and confirm it scrolls into view.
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
  await createBlank(page, "Research full rail");
  await setPageView(page, false);
  await addSources(page, 60);
  await expect(page.locator(".research-rail .spy-rail .spy-line")).toHaveCount(60);
  await waitTwoFrames(page);

  const m60 = await railMetrics(page, ".research-rail .spy-rail");
  expect(m60!.full).toBe(true);
  expect(m60!.minPitch).toBeGreaterThanOrEqual(11);
  expect(m60!.maxPitch).toBeLessThanOrEqual(13);
  expect(m60!.scrollHeight).toBeGreaterThan(m60!.clientHeight);

  // Active dash is in view.
  const activeInView = await page.evaluate(() => {
    const rail = document.querySelector<HTMLElement>(".research-rail .spy-rail")!;
    const active = rail.querySelector<HTMLElement>('.spy-line[data-state="active"]')!;
    const r = active.getBoundingClientRect();
    const b = rail.getBoundingClientRect();
    return r.top >= b.top - 1 && r.bottom <= b.bottom + 1;
  });
  expect(activeInView).toBe(true);

  // 12 sources: fits in the rail, not full.
  await createBlank(page, "Research 12");
  await setPageView(page, false);
  await addSources(page, 12);
  await expect(page.locator(".research-rail .spy-rail .spy-line")).toHaveCount(12);
  await waitTwoFrames(page);
  const m12 = await railMetrics(page, ".research-rail .spy-rail");
  expect(m12!.full).toBe(false);
  expect(m12!.minPitch).toBeGreaterThanOrEqual(11);

  // Sidebar with 60 sections: never full.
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
  await waitTwoFrames(page);

  const clearance = await page.evaluate(() => {
    const lines = [...document.querySelectorAll<HTMLElement>(".comment-rail .spy-line")];
    const surfaces = [...document.querySelectorAll<HTMLElement>(".writing-surface")];
    const maxWordsRight = Math.max(...surfaces.map((s) => s.getBoundingClientRect().right));
    const minLineLeft = Math.min(...lines.map((l) => l.getBoundingClientRect().left));
    return minLineLeft - maxWordsRight;
  });
  expect(clearance).toBeGreaterThanOrEqual(0);

  // Split pane at 112 px floor: open split with Cmd/Ctrl-click on the second section, drag divider so right pane is ~112 px wide.
  await showTuckedSidebar(page);
  await page.locator('.sidebar-group[data-group="manuscript"] .entry-row .entry-main').nth(1).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);

  // Open Research and narrow viewport to 850x600 so dragging the divider pushes the right pane near its 112 px floor.
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.setViewportSize({ width: 850, height: 600 });
  await waitTwoFrames(page);
  const divider = page.getByRole("separator", { name: "Resize split view" });
  const box = (await divider.boundingBox())!;
  const paneRight = await page.evaluate(() => document.querySelectorAll(".split-pane")[1].getBoundingClientRect().right);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(paneRight - 10, box.y + box.height / 2, { steps: 10 });
  await page.mouse.up();
  await waitTwoFrames(page);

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

  // At 1440px without Research, the wide pane draws a rail and goToComment still works.
  await page.getByRole("button", { name: "Close research", exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await waitTwoFrames(page);
  const wideRail = page.locator(".split-pane .comment-rail .spy-line").first();
  await expect(wideRail).toBeVisible();
  await wideRail.click();
  expect(await getView(page)).toMatchObject({ selectedId: seeded.attached });
});

test("comment rail: edge inset and pitch with 12 comments, with and without panels", async ({ page }, testInfo) => {
  const sizes = [[1440, 900], [2560, 1440]] as const;
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedAndShow(page, ["attached"], { many: 11 });
  await setZoom(page, 100);
  await expect(dashes(page)).toHaveCount(12);
  await waitTwoFrames(page);

  // Verify --edge-main inset with and without Research & History.
  const base = await railMetrics(page, ".comment-rail .spy-rail");
  expect(Math.abs(base!.inset - base!.edgeMain)).toBeLessThanOrEqual(1);

  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await waitTwoFrames(page);
  const withResearch = await railMetrics(page, ".comment-rail .spy-rail");
  expect(Math.abs(withResearch!.inset - withResearch!.edgeMain)).toBeLessThanOrEqual(1);

  await page.getByRole("button", { name: "Close research", exact: true }).click();
  await waitTwoFrames(page);
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).first().click();
  await waitTwoFrames(page);
  const withHistory = await railMetrics(page, ".comment-rail .spy-rail");
  expect(Math.abs(withHistory!.inset - withHistory!.edgeMain)).toBeLessThanOrEqual(1);
  await page.getByRole("button", { name: "Close snapshots & history", exact: true }).click();
  await waitTwoFrames(page);

  for (const [w, h] of sizes) {
    await page.setViewportSize({ width: w, height: h });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await waitTwoFrames(page);
      const m = await railMetrics(page, ".comment-rail .spy-rail");
      expect(Math.abs(m!.inset - m!.edgeMain), `inset 12 ${w}x${h} ${scheme}`).toBeLessThanOrEqual(1);
      expect(m!.minPitch, `minPitch 12 ${w}x${h} ${scheme}`).toBeGreaterThanOrEqual(11);
      expect(m!.maxPitch, `maxPitch 12 ${w}x${h} ${scheme}`).toBeLessThanOrEqual(13);
      await page.screenshot({ path: testInfo.outputPath(`rail-12-${w}x${h}-${scheme}.png`) });
    }
  }
});

test("comment rail: edge inset and pitch with 60 comments, light and dark", async ({ page }, testInfo) => {
  const sizes = [[1440, 900], [2560, 1440]] as const;
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedAndShow(page, ["attached"], { many: 59 });
  await setZoom(page, 100);
  await expect(dashes(page)).toHaveCount(60);

  for (const [w, h] of sizes) {
    await page.setViewportSize({ width: w, height: h });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await waitTwoFrames(page);
      const m = await railMetrics(page, ".comment-rail .spy-rail");
      expect(Math.abs(m!.inset - m!.edgeMain), `inset 60 ${w}x${h} ${scheme}`).toBeLessThanOrEqual(1);
      expect(m!.minPitch, `minPitch 60 ${w}x${h} ${scheme}`).toBeGreaterThanOrEqual(11);
      expect(m!.maxPitch, `maxPitch 60 ${w}x${h} ${scheme}`).toBeLessThanOrEqual(13);
      await page.screenshot({ path: testInfo.outputPath(`rail-60-${w}x${h}-${scheme}.png`) });
    }
  }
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
  await waitTwoFrames(page);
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
    await waitTwoFrames(page);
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
  await waitTwoFrames(page);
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
    await waitTwoFrames(page);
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

test("comment rail: a comment from before anchors is found by its words", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const seeded = await seedComments(page);
  await rewrite(page, "no anchor", seeded.attached!);
  await dashOf(page, seeded.attached!).click();
  await expect(page.locator('[role="status"]').filter({ hasText: "Opened commented passage." })).toBeVisible();
});
