import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";

// SC-14: in "Scroll through sections" Focus mode keeps the configured unit (paragraph by default, or one sentence)
// bright in the caret's section only. Every other section is dimmed once, to the "Dimmed text opacity" level and
// not to its square: only the caret's body runs the plugin, the other bodies are dimmed by their slot (data-dimmed).
// The setting has no row until SC-18, so the project stores it, as SC-3's helper does.

type Layout = "pages" | "continuous";
type Unit = "paragraph" | "sentence";
const SENTENCES = "One here. Two here. Three here.";
const editorOf = (page: Page, n: number) => page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true });

async function setLayout(page: Page, layout: Layout) {
  if (layout === "pages") return;
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const proj = JSON.parse(localStorage.getItem(key)!);
    proj.pageLayout = { paper: "letter", margin: 96, ...(proj.pageLayout ?? {}), zoom: 100, mode: "continuous" };
    localStorage.setItem(key, JSON.stringify(proj));
  });
  await page.reload();
  await expect(page.getByRole("textbox", { name: /Writing editor/ }).first()).toBeVisible({ timeout: 60_000 });
}

async function open(page: Page, layout: Layout, unit: Unit, dim: number) {
  await page.addInitScript(({ unit, dim }) => {
    localStorage.setItem("personal-word.focus-mode", "true");
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "focus.unit": unit, "focus.dim": dim }) }));
  }, { unit, dim });
  await page.setViewportSize({ width: 1440, height: 1000 });
  const ids = await seedSections(page, {
    count: 3,
    scroll: true,
    blocks: () => [
      { type: "paragraph", content: [{ type: "text", text: SENTENCES }] },
      { type: "paragraph", content: [{ type: "text", text: "A second paragraph." }] },
    ],
  });
  await setLayout(page, layout);
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await expect(editorOf(page, 3)).toBeVisible();
  return ids;
}

/** The caret goes into the middle sentence ("Two here.") of the section's first paragraph. */
async function caretInMiddle(page: Page, n: number) {
  await editorOf(page, n).evaluate((el) => {
    (el as unknown as { editor: { chain(): { focus(): { setTextSelection(pos: number): { run(): void } } } } }).editor.chain().focus().setTextSelection(13).run();
  });
  await expect.poll(() => editorOf(page, n).evaluate((el) => el.contains(window.getSelection()?.anchorNode ?? null))).toBe(true);
}

/** Click the middle sentence as a writer would, and confirm where the caret landed. */
async function clickMiddle(page: Page, n: number) {
  const paragraph = editorOf(page, n).locator("p").first();
  // The first click focuses a newly mounted editor. Its initial selection may be
  // restored on focus, so place the pointer in the sentence after focus settles.
  await paragraph.click();
  await expect(editorOf(page, n)).toBeFocused();
  const point = await paragraph.evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const index = node.textContent?.indexOf("Two here.") ?? -1;
      if (index < 0) continue;
      const range = document.createRange();
      range.setStart(node, index + 3);
      range.setEnd(node, index + 4);
      const rect = range.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    }
    throw new Error("Middle sentence not found");
  });
  await page.mouse.click(point.x, point.y);
  await expect.poll(() => paragraph.evaluate((el) => {
    const selection = window.getSelection();
    if (!selection?.anchorNode || !el.contains(selection.anchorNode)) return -1;
    const range = document.createRange();
    range.selectNodeContents(el);
    range.setEnd(selection.anchorNode, selection.anchorOffset);
    return range.toString().length;
  })).toBeGreaterThan(9);
  await expect.poll(() => paragraph.evaluate((el) => {
    const selection = window.getSelection();
    if (!selection?.anchorNode || !el.contains(selection.anchorNode)) return Infinity;
    const range = document.createRange();
    range.selectNodeContents(el);
    range.setEnd(selection.anchorNode, selection.anchorOffset);
    return range.toString().length;
  })).toBeLessThan(20);
}

/** A paragraph's opacity as seen: its own times every ancestor's. */
const seen = (page: Page, n: number, p: number) =>
  editorOf(page, n).locator("p").nth(p).evaluate((el) => {
    let value = 1;
    for (let node: Element | null = el; node; node = node.parentElement) value *= Number(getComputedStyle(node).opacity);
    return Math.round(value * 1000) / 1000;
  });
const focusDims = (page: Page, n: number, p: number) => editorOf(page, n).locator("p").nth(p).locator(".focus-dim").count();

async function expectOthersDimmed(page: Page, bright: number, dim: number) {
  for (const n of [1, 2, 3].filter((n) => n !== bright)) {
    await expect.poll(() => seen(page, n, 0), { message: `Section ${n}, paragraph 1` }).toBe(dim);
    await expect.poll(() => seen(page, n, 1), { message: `Section ${n}, paragraph 2` }).toBe(dim);
    // Dimmed once: the slot does it, the plugin adds nothing inside the other bodies.
    expect(await editorOf(page, n).locator(".focus-dim").count(), `Section ${n} plugin dimming`).toBe(0);
  }
}

async function expectBright(page: Page, n: number, unit: Unit, dim: number) {
  await expect.poll(() => seen(page, n, 0), { message: "the caret's paragraph" }).toBe(1);
  await expect.poll(() => seen(page, n, 1), { message: "the caret section's second paragraph" }).toBe(dim);
  if (unit === "paragraph") {
    expect(await focusDims(page, n, 0)).toBe(0);
  } else {
    const dims = editorOf(page, n).locator("p").first().locator(".focus-dim");
    await expect(dims).toHaveCount(2);
    await expect(dims.nth(0)).toHaveText("One here. ");
    await expect(dims.nth(1)).toHaveText(" Three here.");
    // The middle sentence is outside every dimmed span.
    expect(await editorOf(page, n).locator("p").first().evaluate((el) => el.textContent)).toBe(SENTENCES);
  }
}

/** Capture the same three sections in both window sizes and appearances. */
async function captureFocus(page: Page, testInfo: TestInfo, layout: Layout, unit: Unit, dim: number) {
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const entry = project.entries.find((e: { title: string }) => e.title === "Section 1");
    const lines = [...Array.from({ length: 34 }, (_, j) => `Section 1, paragraph ${j + 1}.`), "End of Section 1."];
    entry.content = { type: "doc", content: lines.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) };
    entry.text = lines.join("\n");
    localStorage.setItem(key, JSON.stringify(project));
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const size of [{ width: 2560, height: 1415, zoom: 75 }, { width: 1240, height: 840, zoom: 45 }]) {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.evaluate(({ layout, zoom }) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const project = JSON.parse(localStorage.getItem(key)!);
      project.pageLayout = { ...project.pageLayout, mode: layout, zoom };
      localStorage.setItem(key, JSON.stringify(project));
    }, { layout, zoom: size.zoom });
    await page.reload();
    await expect(editorOf(page, 2)).toBeVisible({ timeout: 60_000 });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      for (const palette of ["plain", "color"] as const) {
        await page.evaluate(({ scheme, palette }) => {
          document.documentElement.dataset.theme = scheme;
          if (palette === "color") document.documentElement.dataset.palette = "color";
          else delete document.documentElement.dataset.palette;
        }, { scheme, palette });
        await clickMiddle(page, 2);
        await expectBright(page, 2, unit, dim);
        await expectOthersDimmed(page, 2, dim);
        // Centre the gap between the end of Section 1 and the start of Section 3.
        await page.evaluate(() => {
          const scroller = document.querySelector<HTMLElement>(".writer-scroll")!;
          const first = document.querySelector<HTMLElement>('[data-entry$="1"] .ProseMirror > p:last-child')!;
          const third = document.querySelector<HTMLElement>('[data-entry$="3"] .ProseMirror > p:first-child')!;
          const view = scroller.getBoundingClientRect();
          const middle = (first.getBoundingClientRect().bottom + third.getBoundingClientRect().top) / 2;
          scroller.scrollTop += middle - (view.top + view.bottom) / 2;
        });
        await expect(editorOf(page, 1).locator("p").last()).toBeInViewport();
        await expect(editorOf(page, 3).locator("p").first()).toBeInViewport();
        await expect(editorOf(page, 2).locator("p").first()).toBeInViewport();
        await page.screenshot({ caret: "initial", path: testInfo.outputPath(`focus-${size.width}x${size.height}-${scheme}-${palette}-${layout}-${unit}.png`) });
      }
    }
  }
}

for (const layout of ["pages", "continuous"] as const) {
  for (const unit of ["paragraph", "sentence"] as const) {
    test(`Focus mode keeps the ${unit} bright in the caret's section only (${layout} view)`, async ({ page }, testInfo) => {
      const dim = unit === "sentence" && layout === "continuous" ? 0.5 : 0.35;
      const ids = await open(page, layout, unit, dim);
      await caretInMiddle(page, 2);
      await expectBright(page, 2, unit, dim);
      await expectOthersDimmed(page, 2, dim);
      await expect(page.locator(".section-slot[data-dimmed]")).toHaveCount(2);

      // The caret moves to Section 3: the bright unit moves there and Section 2 dims.
      await clickMiddle(page, 3);
      await expectBright(page, 3, unit, dim);
      await expectOthersDimmed(page, 3, dim);

      // And back into Section 2: as at the start (R6).
      await clickMiddle(page, 2);
      await expectBright(page, 2, unit, dim);
      await expectOthersDimmed(page, 2, dim);
      expect(ids).toHaveLength(3);

      // The hidden toolbar revealed by key leaves the same unit bright, and so does hiding it again.
      const bar = page.getByRole("toolbar", { name: "Formatting" });
      await expect(bar).toHaveCSS("opacity", "0");
      await page.keyboard.press("ControlOrMeta+Alt+t");
      await expect(bar).toHaveCSS("opacity", "1");
      await expectBright(page, 2, unit, dim);
      await expectOthersDimmed(page, 2, dim);
      // The button's tip shows with the keyboard, and Escape takes a tip first (K2): one press for it, one for the bar.
      await expect(page.getByRole("tooltip")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("tooltip")).toHaveCount(0);
      await expect(bar).toHaveCSS("opacity", "1");
      await page.keyboard.press("Escape");
      await expect(bar).toHaveCSS("opacity", "0");
      await expectBright(page, 2, unit, dim);
      await expectOthersDimmed(page, 2, dim);
      if (process.env.SC14_SHOTS) {
        test.setTimeout(180_000);
        await captureFocus(page, testInfo, layout, unit, dim);
      }
    });
  }
}

test("Focus mode off leaves no section dimmed", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("personal-word.focus-mode", "false");
  });
  await seedSections(page, { count: 3, scroll: true });
  await expect(page.locator(".section-slot[data-dimmed]")).toHaveCount(0);
  await expect(page.locator(".focus-dim")).toHaveCount(0);
});
