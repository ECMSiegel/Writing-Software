import { test, expect, type Page } from "@playwright/test";
import { create, para, setPageView, settle } from "./pages-helpers";
import { clipboardOf, docJson } from "./rp-helpers";

// Part RP, card RP-19: with Note placement set to Endnotes, page view draws no
// per-page notes. One block ("Endnotes", class `page-endnotes`) follows the last
// paragraph; if it does not fit under it on its page, the whole block starts on
// the next page, and a sheet is drawn for it.

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true }).first();

type Note = { id: string; text: string };

const lines = (count: number) => Array.from({ length: count }, (_, i) => para(`Line ${i + 1} of the page test`));

const withRefs = (blocks: any[], refs: [at: number, id: string][]) =>
  blocks.map((block, i) => {
    const mine = refs.filter(([at]) => at === i);
    if (!mine.length) return block;
    return { ...block, content: [...block.content, ...mine.map(([, id]) => ({ type: "footnoteReference", attrs: { id } }))] };
  });

/** Puts `blocks` in every section, `footnotes` in the research data and the placement in the settings, then reloads. */
async function seed(page: Page, blocks: unknown[], footnotes: Note[], notes: "foot" | "end") {
  await page.evaluate(
    ({ content, list, placement }) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const p = JSON.parse(localStorage.getItem(key)!);
      p.entries.forEach((entry: any) => {
        if (entry.kind !== "section") return;
        entry.content = { type: "doc", content };
        entry.text = content
          .map((b: any) => (b.content ?? []).map((c: any) => c.text ?? "").join(""))
          .join("\n");
      });
      p.research = { ...(p.research ?? {}), sources: [], notes: [], footnotes: list };
      p.documentSettings = { ...(p.documentSettings ?? {}), notes: placement };
      localStorage.setItem(key, JSON.stringify(p));
      localStorage.setItem("personal-word.restoreTabs", "true");
      localStorage.setItem("folio.lastProject", p.id);
      localStorage.setItem("personal-word.prose-check", "false");
    },
    { content: blocks, list: footnotes, placement: notes },
  );
  await page.reload();
  await expect(editorOf(page)).toBeVisible();
}

async function open(page: Page, blocks: unknown[], notes: Note[], placement: "foot" | "end") {
  await seed(page, blocks, notes, placement);
  await setPageView(page, true);
  await expect(page.locator(".is-paged").first()).toBeVisible();
  await settle(page);
  await settle(page);
}

type Read = {
  pitch: number;
  margin: number;
  contentHeight: number;
  contentWidth: number;
  /** Bottom of the last top-level block, unzoomed px from the surface top. */
  lastBottom: number;
  /** Index of the first block on each page. */
  firstOfPage: number[];
  sheets: number;
  footBlocks: number;
  ends: { top: number; left: number; width: number; height: number; label: string; text: string }[];
};
const read = (page: Page): Promise<Read> =>
  page.evaluate(() => {
    const paper = document.querySelector<HTMLElement>(".editor-paper")!;
    const surface = paper.querySelector<HTMLElement>(".ProseMirror")!;
    const vars = getComputedStyle(paper);
    const num = (name: string) => parseFloat(vars.getPropertyValue(name)) || 0;
    const margin = num("--page-margin");
    const pitch = num("--page-height") + num("--page-gap");
    const within = (el: HTMLElement) => {
      let y = 0;
      let node: HTMLElement | null = el;
      while (node && node !== surface) {
        y += node.offsetTop;
        node = node.offsetParent as HTMLElement | null;
      }
      return y;
    };
    const blocks = [...surface.children].filter((c) => !c.classList.contains("page-spacer")) as HTMLElement[];
    const tops = blocks.map(within);
    const firstOfPage: number[] = [];
    tops.forEach((t, i) => {
      const p = Math.max(0, Math.floor((t + 1) / pitch));
      if (firstOfPage[p] === undefined) firstOfPage[p] = i;
    });
    const last = blocks[blocks.length - 1];
    return {
      pitch,
      margin,
      contentHeight: num("--page-height") - 2 * margin,
      contentWidth: num("--content-width"),
      lastBottom: within(last) + last.offsetHeight,
      firstOfPage,
      sheets: document.querySelectorAll(".page-sheet").length,
      footBlocks: document.querySelectorAll(".page-footnotes").length,
      ends: [...document.querySelectorAll<HTMLElement>(".page-endnotes")].map((el) => ({
        top: el.offsetTop,
        left: el.offsetLeft,
        width: el.offsetWidth,
        height: el.offsetHeight,
        label: el.getAttribute("aria-label") ?? "",
        text: el.textContent ?? "",
      })),
    };
  });

const long = "ENDNOTE-LONG A long note that needs several lines to be read in full, with enough words to fill the column more than once over. ".repeat(3);

/** The block count that leaves `free` lines empty at the foot of page 3 (index 2). */
async function lastPageFreeLines(page: Page, free: number) {
  await create(page, "Endnote fixtures");
  await open(page, lines(300), [], "foot");
  const g = await read(page);
  return g.firstOfPage[3] - free;
}

async function chooseNotes(page: Page, label: "Footnotes" | "Endnotes") {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  await page.locator('[data-setting="page.notes"]').getByRole("button", { name: "Note placement" }).click();
  await page.getByRole("option", { name: label, exact: true }).click();
  await page.keyboard.press("Escape");
  await settle(page);
  await settle(page);
}

test.describe("endnotes in page view", () => {
  test.use({ viewport: { width: 1240, height: 840 } });

  const short: Note[] = [{ id: "e1", text: "ENDNOTE-ONE a short note." }, { id: "e2", text: "ENDNOTE-TWO another short note." }];

  test("(a)(b)(e) no per-page notes; one Endnotes block follows the last paragraph, inside the text column", async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    const count = await lastPageFreeLines(page, 6);
    await open(page, withRefs(lines(count), [[3, "e1"], [10, "e2"]]), short, "end");
    const g = await read(page);
    expect(g.footBlocks, "(a) no .page-footnotes block").toBe(0);
    expect(g.ends, "(b) exactly one block").toHaveLength(1);
    const [end] = g.ends;
    expect(end.label, "(e) label").toBe("Endnotes");
    await expect(page.getByRole("region", { name: "Endnotes", exact: true })).toBeVisible();
    expect(end.text).toContain("ENDNOTE-ONE");
    expect(end.text).toContain("ENDNOTE-TWO");
    // 24 px under the last paragraph, in the page's text column.
    expect(Math.abs(end.top - (g.margin + g.lastBottom + 24))).toBeLessThanOrEqual(1);
    expect(end.left).toBeCloseTo(g.margin, 0);
    expect(end.width).toBeCloseTo(g.contentWidth, 0);
    expect(g.sheets).toBe(3);
    expect(end.top + end.height).toBeLessThanOrEqual(2 * g.pitch + g.margin + g.contentHeight + 1);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.locator(".page-endnotes").scrollIntoViewIfNeeded();
      await settle(page);
      await page.screenshot({ path: testInfo.outputPath(`rp19-endnotes-${scheme}.png`) });
    }
  });

  test("(c) a block that does not fit moves whole to the next page, and a sheet is drawn for it", async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    const count = await lastPageFreeLines(page, 1);
    const six: Note[] = Array.from({ length: 6 }, (_, i) => ({ id: `n${i}`, text: `${long} ${i}` }));
    await open(page, withRefs(lines(count), six.map((n, i) => [3 + i, n.id] as [number, string])), six, "end");
    const g = await read(page);
    expect(g.footBlocks).toBe(0);
    expect(g.sheets, "four sheets").toBe(4);
    const [end] = g.ends;
    expect(end.text.match(/ENDNOTE-LONG/g)).toHaveLength(18);
    expect(Math.abs(end.top - (3 * g.pitch + g.margin)), "top = the 4th page's text top").toBeLessThanOrEqual(1);
    expect(end.top + end.height).toBeLessThanOrEqual(3 * g.pitch + g.margin + g.contentHeight + 1);
    await page.locator(".page-endnotes").scrollIntoViewIfNeeded();
    await settle(page);
    await page.screenshot({ path: testInfo.outputPath("rp19-moved-whole.png") });
  });

  test("(d) switching back to Footnotes restores per-page notes and three sheets", async ({ page }) => {
    test.setTimeout(180_000);
    const count = await lastPageFreeLines(page, 6);
    await open(page, withRefs(lines(count), [[3, "e1"], [10, "e2"]]), short, "end");
    expect((await read(page)).ends).toHaveLength(1);
    await chooseNotes(page, "Footnotes");
    const foot = await read(page);
    expect(foot.ends).toHaveLength(0);
    expect(foot.footBlocks).toBeGreaterThanOrEqual(1);
    expect(foot.sheets).toBe(3);
    await chooseNotes(page, "Endnotes");
    const again = await read(page);
    expect(again.footBlocks).toBe(0);
    expect(again.ends).toHaveLength(1);
    expect(again.sheets).toBe(3);
  });

  test("(f) the block is not in the document and not in a select-all copy", async ({ page }) => {
    test.setTimeout(180_000);
    const count = await lastPageFreeLines(page, 6);
    await open(page, withRefs(lines(count), [[3, "e1"]]), short, "end");
    expect(JSON.stringify(await docJson(page))).not.toContain("ENDNOTE");
    await editorOf(page).click();
    await page.keyboard.press("ControlOrMeta+A");
    const copy = await clipboardOf(page);
    expect(copy.text).not.toContain("ENDNOTE");
    expect(copy.html).not.toContain("page-endnotes");
    expect(copy.text).toContain("Line 1 of the page test");
  });

  test("(g) a section with no notes shows no block", async ({ page }) => {
    test.setTimeout(180_000);
    const count = await lastPageFreeLines(page, 6);
    await open(page, lines(count), short, "end");
    const g = await read(page);
    expect(g.ends).toHaveLength(0);
    expect(g.footBlocks).toBe(0);
    expect(g.sheets).toBe(3);
  });
});
