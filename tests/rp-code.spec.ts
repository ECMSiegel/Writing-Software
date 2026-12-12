import { test, expect, type Page } from "@playwright/test";
import { create, para, seedBlocks, setPageView, setZoom, settle } from "./pages-helpers";
import { boundariesOf, clipboardOf, docJson, pageStartsOk, savedEntry, selectRange, spacerCount } from "./rp-helpers";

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

const setDoc = (page: Page, content: unknown[]) =>
  editorOf(page).evaluate((el: any, c: any) => el.editor.commands.setContent({ type: "doc", content: c }), content);

const inlineInCode = (page: Page) => editorOf(page).evaluate((el: HTMLElement) => el.querySelectorAll("pre .page-spacer[data-inline]").length);

async function scan(page: Page, blocks: unknown[], found: () => Promise<boolean>, from = 12, to = 44) {
  for (let n = from; n <= to; n++) {
    await setDoc(page, [...empties(n), ...blocks]);
    await settle(page);
    await settle(page);
    if (await found()) return n;
  }
  return null;
}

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

const textStart = (page: Page, value: string) =>
  editorOf(page).evaluate((el: any, wanted: string) => {
    let found = -1;
    el.editor.state.doc.descendants((node: any, pos: number) => {
      if (found < 0 && node.isText && node.text!.startsWith(wanted)) found = pos;
    });
    return found;
  }, value);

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
      await settle(page);
      await settle(page);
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
    await settle(page);
    await settle(page);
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
      await page.waitForTimeout(1500); // the save is debounced: let it start before reading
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
    const shape = async () => (await boundariesOf(page)).map((b) => ({ pos: b.pos, height: Math.round(b.height), split: Math.round(b.split) }));
    for (const zoom of [100, 50, 75, 125, 150]) {
      await setZoom(page, zoom);
      await settle(page);
      await settle(page);
      const starts = await pageStartsOk(page, 1);
      test.info().annotations.push({ type: "pageStartsOk", description: `toolbar ${zoom}: worst ${starts.worst}` });
      expect(starts.ok, `zoom ${zoom}: worst ${starts.worst}`).toBe(true);
    }
    await setZoom(page, 100);
    await settle(page);
    const before = await shape();
    const at = await textStart(page, "line 1 ");
    await editorOf(page).evaluate((el: any, pos: number) => {
      el.editor.chain().insertContentAt(pos, "x").run();
      el.editor.chain().deleteRange({ from: pos, to: pos + 1 }).run();
    }, at);
    await settle(page);
    await settle(page);
    expect(await shape()).toEqual(before);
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

  test("(h) shots: a split code block, light and dark", async ({ page }, testInfo) => {
    await start(page);
    const n = await scan(page, [codeBlock(lines(40)), para("after")], codeSplits(page));
    expect(n).not.toBeNull();
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await settle(page);
      await editorOf(page).evaluate((el: HTMLElement) => el.querySelector<HTMLElement>("pre .page-spacer")!.scrollIntoView({ block: "center" }));
      await page.screenshot({ path: testInfo.outputPath(`rp7-code-${scheme}.png`) });
    }
  });
});
