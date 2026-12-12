import { test, expect, type Page } from "@playwright/test";
import { create, para, pngColumn, seedBlocks, setPageView, setZoom, settle } from "./pages-helpers";
import { boundariesOf, clipboardOf, docJson, pageStartsOk, savedEntry, selectRange, spacerCount } from "./rp-helpers";

// Part RP, card RP-5: a block quote that reaches the page bottom continues on
// the next page. The break is a `div.page-spacer[data-nested]` between two
// paragraphs of the `blockquote` (or an in-paragraph spacer inside one), drawn
// by the pagination plugin and never part of the document.

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true }).first();
const WORDS = ["alpha", "beta", "gamma", "delta", "evidence", "measure", "page"];
const words = (count: number, tag: string) => `${tag} ` + Array.from({ length: count }, (_, i) => WORDS[i % 7]).join(" ") + ".";
const empties = (n: number) => Array.from({ length: n }, () => para(""));
const quote = (...content: unknown[]) => ({ type: "blockquote", content });
const quoteOf = (count: number, wordCount = 40) => quote(...Array.from({ length: count }, (_, i) => para(words(wordCount, `Q${i + 1}`))));
const item = (...content: unknown[]) => ({ type: "listItem", content });
const bullets = (...items: unknown[]) => ({ type: "bulletList", content: items });

const setDoc = (page: Page, content: unknown[]) =>
  editorOf(page).evaluate((el: any, c: any) => el.editor.commands.setContent({ type: "doc", content: c }), content);

const nestedIn = (page: Page, parentTag: string) =>
  editorOf(page).evaluate(
    (el: HTMLElement, tag: string) =>
      [...el.querySelectorAll<HTMLElement>(".page-spacer[data-nested]")]
        .filter((s) => s.parentElement!.tagName === tag)
        .map((s) => ({ before: s.previousElementSibling?.tagName ?? null, after: s.nextElementSibling?.tagName ?? null, tag: s.tagName })),
    parentTag,
  );

const inlineIn = (page: Page, ancestorTag: string) =>
  editorOf(page).evaluate(
    (el: HTMLElement, tag: string) => [...el.querySelectorAll<HTMLElement>(".page-spacer[data-inline]")].filter((s) => s.closest(tag)).length,
    ancestorTag,
  );

/** Sets `[empties(n), ...blocks]` for n from `from` to `to` until `found` is true; returns n. */
async function scan(page: Page, blocks: unknown[], found: () => Promise<boolean>, from = 14, to = 42) {
  for (let n = from; n <= to; n++) {
    await setDoc(page, [...empties(n), ...blocks]);
    await settle(page);
    await settle(page);
    if (await found()) return n;
  }
  return null;
}

const start = async (page: Page) => {
  await create(page, "Quote pages");
  await seedBlocks(page, [para("x")]);
  await setPageView(page, true);
  await expect(editorOf(page)).toBeVisible();
};

/** Document position of the start of the text node whose text starts with `value`. */
const textStart = (page: Page, value: string) =>
  editorOf(page).evaluate((el: any, wanted: string) => {
    let found = -1;
    el.editor.state.doc.descendants((node: any, pos: number) => {
      if (found < 0 && node.isText && node.text!.startsWith(wanted)) found = pos;
    });
    return found;
  }, value);

test.describe("block quotes across a page break", () => {
  test.use({ viewport: { width: 1240, height: 840 } });
  test.setTimeout(240_000);

  test("(a) a quote of four paragraphs breaks between paragraphs: a nested spacer is a child of the blockquote", async ({ page }) => {
    await start(page);
    const n = await scan(page, [quoteOf(4), ...[para("after")]], async () => (await nestedIn(page, "BLOCKQUOTE")).length > 0);
    expect(n, "a layout with a break between two quote paragraphs").not.toBeNull();
    for (const s of await nestedIn(page, "BLOCKQUOTE")) expect(s).toMatchObject({ before: "P", after: "P", tag: "DIV" });
    expect(await editorOf(page).evaluate((el: HTMLElement) => el.querySelectorAll("blockquote").length)).toBe(1);
    expect((await pageStartsOk(page, 1)).ok).toBe(true);
  });

  test("(b) one 12-line quote paragraph splits inside, two lines stay and two go", async ({ page }) => {
    await start(page);
    const n = await scan(page, [quote(para(words(150, "Long")))], async () => (await inlineIn(page, "blockquote")) > 0);
    expect(n, "a layout with a break inside the quote paragraph").not.toBeNull();
    const facts = await editorOf(page).evaluate((el: HTMLElement) => {
      const spacer = el.querySelector<HTMLElement>("blockquote .page-spacer[data-inline]")!;
      const p = spacer.closest("p")!;
      const lineH = parseFloat(getComputedStyle(p).lineHeight) || 24;
      const r = spacer.getBoundingClientRect();
      const pr = p.getBoundingClientRect();
      return { above: (r.top - pr.top) / lineH, below: (pr.bottom - r.bottom) / lineH };
    });
    expect(facts.above).toBeGreaterThanOrEqual(1.9);
    expect(facts.below).toBeGreaterThanOrEqual(1.9);
    expect((await pageStartsOk(page, 1)).ok).toBe(true);
  });

  test("(c) a quote inside a list item and a list inside a quote both split", async ({ page }) => {
    await start(page);
    const inItem = [bullets(item(para("Lead"), quoteOf(5)))];
    const n1 = await scan(page, inItem, async () => (await nestedIn(page, "BLOCKQUOTE")).length > 0);
    expect(n1, "a quote in a list item with a break between its paragraphs").not.toBeNull();
    expect((await pageStartsOk(page, 1)).ok).toBe(true);
    const inQuote = [quote(bullets(...Array.from({ length: 8 }, (_, i) => item(para(words(30, `B${i + 1}`))))))];
    const n2 = await scan(page, inQuote, async () => (await nestedIn(page, "UL")).length > 0);
    expect(n2, "a list in a quote with a break between its items").not.toBeNull();
    expect((await pageStartsOk(page, 1)).ok).toBe(true);
  });

  test("(d) page starts hold at zoom 50 to 150, and a second measuring pass changes nothing", async ({ page }) => {
    await start(page);
    const n = await scan(page, [quoteOf(4)], async () => (await nestedIn(page, "BLOCKQUOTE")).length > 0);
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
    const at = await textStart(page, "Q1");
    await editorOf(page).evaluate((el: any, pos: number) => {
      el.editor.chain().insertContentAt(pos, "x").run();
      el.editor.chain().deleteRange({ from: pos, to: pos + 1 }).run();
    }, at);
    await settle(page);
    await settle(page);
    expect(await shape()).toEqual(before);
  });

  test("(e) a split quote changes nothing in the document (SAME-DOC)", async ({ page }) => {
    await start(page);
    const n = await scan(page, [quoteOf(4)], async () => (await nestedIn(page, "BLOCKQUOTE")).length > 0);
    expect(n).not.toBeNull();
    const original = await docJson(page);
    const countBefore = await spacerCount(page);
    const around = await editorOf(page).evaluate((el: HTMLElement) => {
      const s = el.querySelector<HTMLElement>("blockquote > .page-spacer[data-nested]")!;
      return { above: s.previousElementSibling!.textContent!.slice(0, 3), below: s.nextElementSibling!.textContent!.slice(0, 3) };
    });
    const from = (await textStart(page, around.above)) + 2;
    const to = (await textStart(page, around.below)) + 3;
    await setPageView(page, false);
    expect(await docJson(page)).toEqual(original);
    await expect.poll(() => spacerCount(page)).toBe(0);
    const typing = async () => {
      await selectRange(page, from);
      await page.keyboard.type("x");
      await settle(page);
      const saved = await savedEntry(page);
      // The keystroke landed: the document differs from the original while "x" is in it.
      expect(JSON.stringify(await docJson(page))).not.toBe(JSON.stringify(original));
      await page.keyboard.press("Backspace");
      await settle(page);
      return saved;
    };
    const off = await typing();
    await setPageView(page, true);
    await settle(page);
    const on = await typing();
    expect(on).toEqual(off);
    expect(await docJson(page)).toEqual(original);
    expect(await spacerCount(page)).toBe(countBefore);
    await selectRange(page, from, to);
    const clipOn = await clipboardOf(page);
    expect(clipOn.html).not.toContain("page-spacer");
    await setPageView(page, false);
    await selectRange(page, from, to);
    expect(clipOn.text).toBe((await clipboardOf(page)).text);
    await setPageView(page, true);
    await settle(page);
    // SAME-DOC (d): Cut and Delete of a selection across the break, each undone.
    for (const key of ["ControlOrMeta+x", "Delete"]) {
      await selectRange(page, from, to);
      await page.keyboard.press(key);
      await settle(page);
      expect(await docJson(page), key).not.toEqual(original);
      await page.keyboard.press("ControlOrMeta+z");
      await settle(page);
      expect(await docJson(page), key).toEqual(original);
    }
    // SAME-DOC (e): a character typed just above the break and undone leaves the document and the break as they were.
    await selectRange(page, from);
    const before = await spacerCount(page);
    await page.keyboard.type("q");
    await settle(page);
    await page.keyboard.press("ControlOrMeta+z");
    await settle(page);
    expect(await docJson(page)).toEqual(original);
    expect(await spacerCount(page)).toBe(before);
    expect(before).toBe(countBefore);
  });

  test("(f) Backspace at the start of the paragraph after the break joins it to the one above, as on one page", async ({ page }) => {
    await start(page);
    const n = await scan(page, [quoteOf(4)], async () => (await nestedIn(page, "BLOCKQUOTE")).length > 0);
    expect(n).not.toBeNull();
    const below = await editorOf(page).evaluate((el: HTMLElement) =>
      el.querySelector<HTMLElement>("blockquote > .page-spacer[data-nested]")!.nextElementSibling!.textContent!.slice(0, 3),
    );
    const at = await textStart(page, below);
    const original = await docJson(page);
    await setPageView(page, false);
    await selectRange(page, at);
    await page.keyboard.press("Backspace");
    await settle(page);
    const off = await docJson(page);
    expect(off).not.toEqual(original);
    await page.keyboard.press("ControlOrMeta+z");
    await settle(page);
    expect(await docJson(page)).toEqual(original);
    await setPageView(page, true);
    await settle(page);
    await selectRange(page, at);
    await page.keyboard.press("Backspace");
    await settle(page);
    expect(await docJson(page)).toEqual(off);
  });

  test("(h) shots: a split quote, light and dark", async ({ page }, testInfo) => {
    await start(page);
    const n = await scan(page, [quoteOf(4), para("after")], async () => (await nestedIn(page, "BLOCKQUOTE")).length > 0);
    expect(n).not.toBeNull();
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await settle(page);
      await editorOf(page).evaluate((el: HTMLElement) =>
        el.querySelector<HTMLElement>("blockquote > .page-spacer[data-nested]")!.scrollIntoView({ block: "center" }),
      );
      await page.screenshot({ path: testInfo.outputPath(`rp5-quote-${scheme}.png`) });
    }
  });
});

// Card RP-6: the quote bar stops at the page's end and starts again on the next
// page. The spacer carries up to three `div.page-bar-cover` over the bar's
// column (sheet colour, desk colour over the gap, sheet colour); the covers are
// drawn with the spacer and are never part of the document.

/**
 * Screenshots the first spacer that matches `selector` and compares, row by row
 * over the spacer, the pixels of the bar's column (the nearest quote's left
 * border) with a clear column inside the same spacer. Returns the rows that
 * differ (the bar showing through the margins or the gap) and whether the bar
 * is visible in the text just above and just below the spacer.
 */
async function barOverSpacer(page: Page, selector: string) {
  const geo = await editorOf(page).evaluate((el: HTMLElement, sel: string) => {
    const spacer = el.querySelector<HTMLElement>(sel)!;
    spacer.scrollIntoView({ block: "center" });
    const r = spacer.getBoundingClientRect();
    const quote = spacer.closest("blockquote")!.getBoundingClientRect();
    const scale = r.height / (parseFloat(spacer.style.height) || r.height);
    const paper = spacer.closest<HTMLElement>(".editor-paper")!;
    const gap = parseFloat(getComputedStyle(paper).getPropertyValue("--page-gap")) * scale;
    const splitY = r.top + Number(spacer.dataset.split) * scale;
    return { top: r.top, bottom: r.bottom, splitY, gapEnd: splitY + gap, barX: quote.left + scale, refX: r.left + r.width / 2, covers: spacer.querySelectorAll(".page-bar-cover").length };
  }, selector);
  const png = await page.screenshot();
  const bar = await pngColumn(page, png, Math.round(geo.barX));
  const ref = await pngColumn(page, png, Math.round(geo.refX));
  const same = (y: number) => bar[y].every((v, i) => Math.abs(v - ref[y][i]) <= 2);
  const bad: number[] = [];
  for (let y = Math.ceil(geo.top) + 3; y < Math.floor(geo.bottom) - 3; y++) {
    if (Math.abs(y - geo.splitY) < 3 || Math.abs(y - geo.gapEnd) < 3) continue;
    if (!same(y)) bad.push(y);
  }
  const visible = (from: number) => [0, 1, 2, 3, 4, 5].some((d) => !same(Math.round(from) + d));
  return { ...geo, bad, aboveVisible: visible(geo.top - 14), belowVisible: visible(geo.bottom + 6) };
}

test.describe("the quote bar across a page break", () => {
  test.use({ viewport: { width: 1240, height: 840 } });
  test.setTimeout(240_000);

  const split = (page: Page) => scan(page, [quoteOf(4), para("after")], async () => (await nestedIn(page, "BLOCKQUOTE")).length > 0);

  test("(a) over the gap and the margins the bar's column shows the desk and the sheet, light and dark, Plain and Color", async ({ page }) => {
    await start(page);
    expect(await split(page)).not.toBeNull();
    for (const palette of ["plain", "color"]) {
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.evaluate((p) => (p === "color" ? document.documentElement.setAttribute("data-palette", "color") : document.documentElement.removeAttribute("data-palette")), palette);
        await settle(page);
        const out = await barOverSpacer(page, "blockquote > .page-spacer[data-nested]");
        const label = `${palette} ${scheme}`;
        expect(out.covers, label).toBe(3);
        expect(out.bad, `${label}: rows where the bar shows over the spacer`).toEqual([]);
        // (b) the bar is there on both pages' text.
        expect(out.aboveVisible, `${label}: bar above the break`).toBe(true);
        expect(out.belowVisible, `${label}: bar below the break`).toBe(true);
      }
    }
  });

  test("(c) a quote with no break has no cover elements", async ({ page }) => {
    await start(page);
    await setDoc(page, [para("Short"), quote(para("Just one short quoted line."))]);
    await settle(page);
    expect(await spacerCount(page, ".page-bar-cover")).toBe(0);
  });

  test("(d) a quote inside a list item, split, covers the quote's bar and nothing for the list", async ({ page }) => {
    await start(page);
    const n = await scan(page, [bullets(item(para("Lead"), quoteOf(5)))], async () => (await nestedIn(page, "BLOCKQUOTE")).length > 0);
    expect(n).not.toBeNull();
    const out = await barOverSpacer(page, "blockquote > .page-spacer[data-nested]");
    expect(out.covers).toBe(3);
    expect(out.bad).toEqual([]);
    expect(await spacerCount(page, "ul > .page-spacer .page-bar-cover, li > .page-spacer .page-bar-cover")).toBe(0);
  });

  test("(e) a quote paragraph that splits between lines stops the bar at the gap too", async ({ page }) => {
    await start(page);
    const n = await scan(page, [quote(para(words(150, "Long")))], async () => (await spacerCount(page, "blockquote .page-spacer[data-inline]")) > 0);
    expect(n).not.toBeNull();
    const out = await barOverSpacer(page, "blockquote .page-spacer[data-inline]");
    expect(out.covers).toBe(3);
    expect(out.bad).toEqual([]);
    expect(out.aboveVisible).toBe(true);
    expect(out.belowVisible).toBe(true);
  });

  test("(f) the covers are not in the document or the clipboard", async ({ page }) => {
    await start(page);
    expect(await split(page)).not.toBeNull();
    const original = await docJson(page);
    const around = await editorOf(page).evaluate((el: HTMLElement) => {
      const sp = el.querySelector<HTMLElement>("blockquote > .page-spacer[data-nested]")!;
      return { above: sp.previousElementSibling!.textContent!.slice(0, 3), below: sp.nextElementSibling!.textContent!.slice(0, 3) };
    });
    await selectRange(page, (await textStart(page, around.above)) + 2, (await textStart(page, around.below)) + 3);
    const clip = await clipboardOf(page);
    expect(clip.html).not.toContain("page-bar-cover");
    expect(clip.html).not.toContain("page-spacer");
    expect(JSON.stringify(await docJson(page))).not.toContain("page-bar-cover");
    expect(await docJson(page)).toEqual(original);
  });

  test("(g) a quote holding a paragraph then a list, broken just before the list: the covers sit on the bar", async ({ page }) => {
    await start(page);
    const doc = [quote(para(words(8, "Intro")), bullets(...Array.from({ length: 12 }, (_, i) => item(para(`B${i + 1} one line`))))), para("after")];
    // The break before the list is a spacer in the blockquote, before the ul; the unit below it sits the ul's padding further right.
    const n = await scan(page, doc, async () => (await nestedIn(page, "BLOCKQUOTE")).some((s) => s.after === "UL"), 10, 50);
    expect(n, "a layout with the break just before the list").not.toBeNull();
    const out = await barOverSpacer(page, "blockquote > .page-spacer[data-nested]");
    expect(out.covers).toBe(3);
    expect(out.bad, "rows where the bar shows over the spacer").toEqual([]);
  });

  test("(i) a quote paragraph with a left indent, after a break between paragraphs: the covers sit on the bar", async ({ page }) => {
    await start(page);
    const indented = (text: string) => ({ type: "paragraph", attrs: { indentLeft: "0.5in" }, content: [{ type: "text", text }] });
    const doc = [quote(...Array.from({ length: 6 }, (_, i) => indented(words(20, `I${i + 1}`)))), para("after")];
    const n = await scan(page, doc, async () => (await nestedIn(page, "BLOCKQUOTE")).some((s) => s.after === "P"));
    expect(n, "a layout with a block break between two indented quote paragraphs").not.toBeNull();
    const margin = await editorOf(page).evaluate(
      (el: HTMLElement) => getComputedStyle(el.querySelector<HTMLElement>("blockquote > .page-spacer[data-nested]")!.nextElementSibling!).marginLeft,
    );
    expect(margin).toBe("48px");
    const out = await barOverSpacer(page, "blockquote > .page-spacer[data-nested]");
    expect(out.covers).toBe(3);
    expect(out.bad, "rows where the bar shows over the spacer").toEqual([]);
  });

  test("(h) shots: a split quote with its bar, light and dark, zoom 100 and 150", async ({ page }, testInfo) => {
    await start(page);
    expect(await split(page)).not.toBeNull();
    for (const zoom of [100, 150]) {
      await setZoom(page, zoom);
      await settle(page);
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await settle(page);
        await barOverSpacer(page, "blockquote > .page-spacer[data-nested]");
        await page.screenshot({ path: testInfo.outputPath(`rp6-quote-bar-${scheme}-${zoom}.png`) });
      }
    }
  });
});
