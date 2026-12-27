import { test, expect, type Page } from "@playwright/test";
import { create, para, seedBlocks, setPageView, settle } from "./pages-helpers";
import { boundariesOf, clipboardOf, docJson, holdsAtEveryZoom, pageStartsOk, savedEntry, scanEmpties, selectRange, setDoc, spacerCount, textStart } from "./rp-helpers";

// Part RP, card RP-7: a code block that reaches the page bottom continues on
// the next page. The break is a `span.page-spacer[data-inline]` inside
// `pre > code`, drawn by the pagination plugin and never part of the document.

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true }).first();
const empties = (n: number) => Array.from({ length: n }, () => para(""));
const lines = (count: number, tag = "line") => Array.from({ length: count }, (_, i) => `${tag} ${i + 1} const value${i} = compute(${i});`).join("\n");
const codeBlock = (text: string) => ({ type: "codeBlock", content: [{ type: "text", text }] });
const quote = (...content: unknown[]) => ({ type: "blockquote", content });
const item = (...content: unknown[]) => ({ type: "listItem", content });
const bullets = (...items: unknown[]) => ({ type: "bulletList", content: items });

const inlineInCode = (page: Page) => editorOf(page).evaluate((el: HTMLElement) => el.querySelectorAll("pre .page-spacer[data-inline]").length);

const scan = (page: Page, blocks: unknown[], found: () => Promise<boolean>) => scanEmpties(page, blocks, found, 12, 44);

const start = async (page: Page) => {
  await create(page, "Code pages");
  await seedBlocks(page, [para("x")]);
  await setPageView(page, true);
  await expect(editorOf(page)).toBeVisible();
};

const codeSplits = (page: Page) => async () => (await inlineInCode(page)) > 0;

/** For the first in-code spacer: visual lines above and below it inside its pre, and the spacer's tag. */
const linesAround = (page: Page) =>
  editorOf(page).evaluate((el: HTMLElement) => {
    const spacer = el.querySelector<HTMLElement>("pre .page-spacer[data-inline]")!;
    const pre = spacer.closest("pre")!;
    const lineH = parseFloat(getComputedStyle(pre.querySelector("code") ?? pre).lineHeight) || (parseFloat(getComputedStyle(pre).fontSize) || 13) * 1.2;
    const r = spacer.getBoundingClientRect();
    const pr = pre.getBoundingClientRect();
    const pad = (parseFloat(getComputedStyle(pre).paddingTop) || 0) + (parseFloat(getComputedStyle(pre).paddingBottom) || 0);
    return { above: (r.top - pr.top) / lineH, below: (pr.bottom - r.bottom - pad) / lineH, tag: spacer.tagName, height: r.height };
  });

test.describe("code blocks across a page break", () => {
  test.use({ viewport: { width: 1240, height: 840 } });
  test.setTimeout(240_000);

  test("(a) a 40-line code block at a page end splits: an inline spacer inside pre > code, two lines stay and two go", async ({ page }) => {
    await start(page);
    const n = await scan(page, [codeBlock(lines(40)), para("after")], codeSplits(page));
    expect(n, "a layout with a break inside the code block").not.toBeNull();
    const around = await linesAround(page);
    expect(around.tag).toBe("SPAN");
    expect(around.height).toBeGreaterThan(0);
    expect(around.above).toBeGreaterThanOrEqual(1.9);
    expect(around.below).toBeGreaterThanOrEqual(1.9);
    expect(await editorOf(page).evaluate((el: HTMLElement) => el.querySelectorAll("pre").length)).toBe(1);
    expect((await pageStartsOk(page, 1)).ok).toBe(true);
  });

  test("(b) a block of 3 lines moves whole, whatever the fill", async ({ page }) => {
    await start(page);
    let movedWhole = false;
    for (let n = 14; n <= 44; n++) {
      await setDoc(page, [...empties(n), codeBlock(lines(3)), para("after")]);
      expect(await inlineInCode(page), `${n} empty lines`).toBe(0);
      if (await editorOf(page).evaluate((el: HTMLElement) => el.querySelector("pre")!.previousElementSibling?.classList.contains("page-spacer") ?? false)) {
        movedWhole = true;
        expect((await pageStartsOk(page, 1)).ok, `${n} empty lines`).toBe(true);
      }
    }
    expect(movedWhole, "a layout where the block starts a page").toBe(true);
  });

  test("(c) long lines that wrap count as lines", async ({ page }) => {
    await start(page);
    const long = Array.from({ length: 14 }, (_, i) => `row ${i + 1} ` + "wrapped words keep going and going ".repeat(9)).join("\n");
    const n = await scan(page, [codeBlock(long), para("after")], codeSplits(page));
    expect(n, "a layout with a break inside the wrapped code").not.toBeNull();
    const around = await linesAround(page);
    expect(around.above).toBeGreaterThanOrEqual(1.9);
    expect(around.below).toBeGreaterThanOrEqual(1.9);
    expect((await pageStartsOk(page, 1)).ok).toBe(true);
  });

  test("(d) a block taller than a page splits repeatedly", async ({ page }) => {
    await start(page);
    await setDoc(page, [para("Before"), codeBlock(lines(150)), para("after")]);
    expect(await inlineInCode(page)).toBeGreaterThanOrEqual(2);
    expect((await pageStartsOk(page, 1)).ok).toBe(true);
  });

  test("(e) a split block changes nothing in the document (SAME-DOC), copied text keeps its newlines", async ({ page }) => {
    await start(page);
    const text = lines(40);
    const n = await scan(page, [codeBlock(text), para("after")], codeSplits(page));
    expect(n).not.toBeNull();
    const original = await docJson(page);
    const countBefore = await spacerCount(page);
    const first = await textStart(page, "line 1 ");
    const last = first + text.length;
    const mid = first + text.indexOf("line 20 ") + 3;
    await setPageView(page, false);
    expect(await docJson(page)).toEqual(original);
    await expect.poll(() => spacerCount(page)).toBe(0);
    await setPageView(page, true);
    await settle(page);
    await selectRange(page, first, last);
    const clip = await clipboardOf(page);
    expect(clip.html).not.toContain("page-spacer");
    expect(clip.text).toBe(text);
    await page.keyboard.press("ControlOrMeta+x");
    await settle(page);
    expect(await docJson(page)).not.toEqual(original);
    await page.keyboard.press("ControlOrMeta+z");
    await settle(page);
    expect(await docJson(page)).toEqual(original);
    await setPageView(page, false);
    const typing = async () => {
      await selectRange(page, mid);
      await page.keyboard.type("x");
      await settle(page);
      const saved = await savedEntry(page);
      await page.keyboard.press("Backspace");
      await settle(page);
      return saved;
    };
    const off = await typing();
    await setPageView(page, true);
    await settle(page);
    const on = await typing();
    expect(JSON.stringify(on)).toContain("linxe 20");
    expect(on).toEqual(off);
    expect(await docJson(page)).toEqual(original);
    expect(await spacerCount(page)).toBe(countBefore);
    const brk = (await boundariesOf(page)).find((b) => b.inline)!.pos;
    expect(brk).toBeGreaterThan(first);
    // (d) Delete across the break, then undo.
    await selectRange(page, brk - 10, brk + 10);
    await page.keyboard.press("Delete");
    await settle(page);
    expect(await docJson(page)).not.toEqual(original);
    await page.keyboard.press("ControlOrMeta+z");
    await settle(page);
    expect(await docJson(page)).toEqual(original);
    // (e) a character typed just above the break, then undo: the break is drawn once, not twice.
    await selectRange(page, brk - 3);
    await page.keyboard.type("q");
    await settle(page);
    expect(await docJson(page)).not.toEqual(original);
    await page.keyboard.press("ControlOrMeta+z");
    await settle(page);
    expect(await docJson(page)).toEqual(original);
    expect(await spacerCount(page)).toBe(countBefore);
  });

  test("(f) page starts hold at zoom 50 to 150, and a second measuring pass changes nothing", async ({ page }) => {
    await start(page);
    const n = await scan(page, [codeBlock(lines(40)), para("after")], codeSplits(page));
    expect(n).not.toBeNull();
    await holdsAtEveryZoom(page, "line 1 ", [50, 150]);
  });

  test("(g) a code block inside a list item and inside a quote also splits", async ({ page }) => {
    await start(page);
    const n1 = await scan(page, [bullets(item(para("Lead"), codeBlock(lines(40))))], codeSplits(page));
    expect(n1, "a split in a list item's code block").not.toBeNull();
    expect((await pageStartsOk(page, 1)).ok).toBe(true);
    const n2 = await scan(page, [quote(codeBlock(lines(40)))], codeSplits(page));
    expect(n2, "a split in a quote's code block").not.toBeNull();
    expect((await pageStartsOk(page, 1)).ok).toBe(true);
  });
});
