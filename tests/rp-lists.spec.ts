import { test, expect, type Page } from "@playwright/test";
import { create, dense, para, seedBlocks, setPageView, setZoom, settle } from "./pages-helpers";
import {
  aroundSpacer,
  clipboardOf,
  cutAndDeleteUndo,
  docJson,
  keystrokeSamples,
  pageStartsOk,
  savedEntry,
  selectRange,
  setDoc,
  spacerCount,
  splitDocSetup,
  stableAfterRemeasure,
  textStart,
  typingScript,
} from "./rp-helpers";

// Part RP, card RP-3: a list that reaches the page bottom continues on the
// next page, item by item. The break is a `div.page-spacer[data-nested]`
// between two `li` inside the `ul`/`ol`, drawn by the pagination plugin and
// never part of the document.

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true }).first();

const item = (value: string, second = false) => ({
  type: "listItem",
  content: second ? [para(value), para(`${value} again`)] : [para(value)],
});
const bullets = (count: number, second = false) => ({
  type: "bulletList",
  content: Array.from({ length: count }, (_, i) => item(`Item ${i + 1}`, second)),
});
const numbers = (count: number) => ({
  type: "orderedList",
  content: Array.from({ length: count }, (_, i) => item(`Step ${i + 1}`)),
});
const manyLists = (lists: number, perList: number) =>
  Array.from({ length: lists }, (_, k) => ({
    type: "bulletList",
    content: Array.from({ length: perList }, (_, i) => item(`L${k} item ${i + 1}`)),
  }));

/** Where every nested spacer sits: its parent tag and the tags on either side. */
const nestedSpacers = (page: Page) =>
  editorOf(page).evaluate((el: HTMLElement) =>
    [...el.querySelectorAll<HTMLElement>(".page-spacer[data-nested]")].map((s) => ({
      parent: s.parentElement!.tagName,
      before: s.previousElementSibling?.tagName ?? null,
      after: s.nextElementSibling?.tagName ?? null,
      tag: s.tagName,
      hide: s.dataset.measureHide ?? null,
    })),
  );

/** The text of the item above and the item below the first nested spacer. */
const aroundFirstBreak = (page: Page) =>
  editorOf(page).evaluate((el: HTMLElement) => {
    const spacer = el.querySelector<HTMLElement>(".page-spacer[data-nested]")!;
    const text = (n: Element | null) => (n?.querySelector("p")?.textContent ?? "").replace(/ again$/, "");
    return { above: text(spacer.previousElementSibling), below: text(spacer.nextElementSibling) };
  });

const filler = () => dense(3);

test.describe("lists across a page break", () => {
  test.use({ viewport: { width: 1240, height: 840 } });

  test("(a) a bullet list that crosses a page end gets a nested spacer inside its ul", async ({ page }) => {
    await splitDocSetup(page, [...filler(), bullets(40), ...dense(4)]);
    const nested = await nestedSpacers(page);
    expect(nested.length).toBeGreaterThanOrEqual(1);
    for (const s of nested) {
      expect(s).toMatchObject({ parent: "UL", before: "LI", after: "LI", tag: "DIV", hide: "true" });
    }
    // The list is still one ul, and the item count did not change.
    expect(await editorOf(page).evaluate((el: HTMLElement) => el.querySelectorAll("ul").length)).toBe(1);
    expect(await editorOf(page).evaluate((el: HTMLElement) => el.querySelectorAll("ul > li").length)).toBe(40);
  });

  test("(b) every unit that starts a page sits on the page's text top, at zoom 50 to 150 (i)", async ({ page }) => {
    test.setTimeout(180_000);
    await splitDocSetup(page, [...filler(), bullets(40), ...dense(4)]);
    for (const zoom of [50, 150]) {
      await setZoom(page, zoom);
      await settle(page);
      await settle(page);
      const nested = await nestedSpacers(page);
      expect(nested.length, `zoom ${zoom}: nested spacers`).toBeGreaterThanOrEqual(1);
      const starts = await pageStartsOk(page, 1);
      expect(starts.ok, `zoom ${zoom}: worst ${starts.worst}`).toBe(true);
    }
  });

  test("(d) a numbered list stays one ol, so the browser keeps counting", async ({ page }) => {
    await splitDocSetup(page, [...filler(), numbers(40), ...dense(4)]);
    expect((await nestedSpacers(page)).length).toBeGreaterThanOrEqual(1);
    const facts = await editorOf(page).evaluate((el: HTMLElement) => {
      const lists = el.querySelectorAll("ol");
      return {
        lists: lists.length,
        items: el.querySelectorAll("ol > li").length,
        start: lists[0]?.getAttribute("start"),
        spacersInOl: el.querySelectorAll("ol > .page-spacer").length,
      };
    });
    expect(facts.lists).toBe(1);
    expect(facts.items).toBe(40);
    expect(facts.start).toBeNull();
    expect(facts.spacersInOl).toBeGreaterThanOrEqual(1);
  });

  test("(e) a split list changes nothing in the document (SAME-DOC a to e)", async ({ page }) => {
    test.setTimeout(150_000);
    await splitDocSetup(page, [...filler(), bullets(40), ...dense(4)]);
    await sameDoc(page, ".page-spacer[data-nested]");
  });

  test("(f) Right Arrow crosses the break into the next item, Left Arrow comes back", async ({ page }) => {
    await splitDocSetup(page, [...filler(), bullets(40), ...dense(4)]);
    const around = await aroundFirstBreak(page);
    const endAbove = (await textStart(page, around.above, true)) + around.above.length;
    const startBelow = await textStart(page, around.below, true);
    // RP-17c (as RP-17b): the editor takes focus first and the settle below outlasts ProseMirror's 20 ms post-focus
    // timer, which puts the DOM selection back to the editor's own when they differ. Without this the Right Arrow
    // pressed one frame after `selectRange` focused the editor could have its native caret move undone (lost key).
    await editorOf(page).evaluate((el: any) => el.editor.commands.focus());
    await expect.poll(() => editorOf(page).evaluate((el: any) => el.editor.view.hasFocus() as boolean)).toBe(true);
    await settle(page);
    await selectRange(page, endAbove);
    expect(await editorOf(page).evaluate((el: any) => el.editor.view.hasFocus() as boolean), "the editor kept focus").toBe(true);
    await page.keyboard.press("ArrowRight");
    const head = () => editorOf(page).evaluate((el: any) => el.editor.state.selection.head as number);
    // The paragraph and list item close and open between the two texts: the caret lands on the first
    // character. The editor learns of a native caret move on the browser's selectionchange, so poll.
    await expect.poll(head).toBe(startBelow);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(head).toBe(endAbove);
  });

  test("(g) a click in the gap goes to the end of the item above or the start of the item below", async ({ page }) => {
    await splitDocSetup(page, [...filler(), bullets(40), ...dense(4)]);
    const around = await aroundFirstBreak(page);
    const endAbove = (await textStart(page, around.above, true)) + around.above.length;
    const startBelow = await textStart(page, around.below, true);
    const clickAt = async (offset: number) => {
      const point = await editorOf(page).evaluate((el: HTMLElement, delta: number) => {
        const spacer = el.querySelector<HTMLElement>(".page-spacer[data-nested]")!;
        spacer.scrollIntoView({ block: "center" });
        const r = spacer.getBoundingClientRect();
        const scale = r.height / (parseFloat(spacer.style.height) || r.height);
        return { x: r.left + r.width / 2, y: r.top + (Number(spacer.dataset.split) + delta) * scale };
      }, offset);
      await page.mouse.click(point.x, point.y);
      await settle(page);
      return editorOf(page).evaluate((el: any) => el.editor.state.selection.head as number);
    };
    expect(await clickAt(-3)).toBe(endAbove);
    expect(await clickAt(3)).toBe(startBelow);
  });

  test("(j) a list that starts a page, and a break between its first two items", async ({ page }) => {
    test.setTimeout(240_000);
    await create(page, "List at a page top");
    await seedBlocks(page, [para("x")]);
    await setPageView(page, true);
    const facts = () =>
      editorOf(page).evaluate((el: HTMLElement) => {
        const ul = el.querySelector("ul")!;
        const spacers = [...el.querySelectorAll<HTMLElement>(".page-spacer")];
        return {
          beforeFirst: ul.previousElementSibling?.classList.contains("page-spacer") ?? false,
          betweenOneAndTwo: ul.children[1]?.classList.contains("page-spacer") ?? false,
          spacers: spacers.length,
        };
      });
    let before: number | null = null;
    let between: number | null = null;
    for (let n = 22; n <= 36 && (before === null || between === null); n++) {
      await setDoc(page, [...empties(n), bullets(12)]);
      const f = await facts();
      if (f.beforeFirst && before === null) before = n;
      if (f.betweenOneAndTwo && between === null) between = n;
      if (f.beforeFirst || f.betweenOneAndTwo) {
        const starts = await pageStartsOk(page, 1);
        expect(starts.ok, `${n} empty lines: worst ${starts.worst}`).toBe(true);
      }
    }
    expect(before, "a list whose first item starts a page").not.toBeNull();
    expect(between, "a break between items one and two").not.toBeNull();
  });

  test("(k) a paragraph or heading that starts a page right after a list lands on the page's text top", async ({ page }) => {
    test.setTimeout(240_000);
    await create(page, "Block after a list");
    await seedBlocks(page, [para("x")]);
    await setPageView(page, true);
    const heading = { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "After the list" }] };
    const after: Record<string, unknown> = { paragraph: para("A short line right after the list."), heading };
    for (const kind of ["paragraph", "heading"]) {
      let hit: number | null = null;
      for (let n = 22; n <= 40 && hit === null; n++) {
        await setDoc(page, [...empties(n), bullets(3), after[kind]]);
        const spacerAfterList = await editorOf(page).evaluate((el: HTMLElement) => el.querySelector("ul")!.nextElementSibling?.classList.contains("page-spacer") ?? false);
        if (!spacerAfterList) continue;
        hit = n;
        const starts = await pageStartsOk(page, 1);
        expect(starts.ok, `${kind} after a list, ${n} empty lines: worst ${starts.worst}`).toBe(true);
        // A second measuring pass changes nothing.
        await stableAfterRemeasure(page, "ul + .page-spacer");
      }
      expect(hit, `a ${kind} that starts a page right after the list`).not.toBeNull();
    }
  });

  test("(l) once the pages have settled no spacer is added, removed or redrawn", async ({ page }) => {
    await splitDocSetup(page, [...filler(), bullets(40), ...dense(4)]);
    const changes = await editorOf(page).evaluate(
      (el: HTMLElement) =>
        new Promise<string[]>((resolve) => {
          const seen: string[] = [];
          const isSpacer = (n: Node) => n instanceof HTMLElement && n.classList.contains("page-spacer");
          const observer = new MutationObserver((records) => {
            for (const r of records) {
              for (const n of r.addedNodes) if (isSpacer(n)) seen.push("added");
              for (const n of r.removedNodes) if (isSpacer(n)) seen.push("removed");
              if (r.type === "attributes" && isSpacer(r.target)) seen.push(`attr ${r.attributeName}`);
            }
          });
          observer.observe(el, { subtree: true, childList: true, attributes: true });
          setTimeout(() => {
            observer.disconnect();
            resolve(seen);
          }, 2000);
        }),
    );
    expect(changes).toEqual([]);
  });

  test("(h) typing in a 60-page document of lists stays inside the keystroke budget", async ({ page }, info) => {
    test.setTimeout(240_000);
    await create(page, "List typing budget");
    await seedBlocks(page, manyLists(240, 8));
    await setPageView(page, true);
    await expect.poll(() => page.locator(".page-spacer").count(), { timeout: 60_000 }).toBeGreaterThan(40);
    await settle(page);
    const editor = editorOf(page);
    const sample = async (where: "start" | "middle") => {
      await editor.evaluate((element: any, at: string) => {
        const ed = element.editor;
        let target = 3;
        let index = 0;
        if (at === "middle")
          ed.state.doc.descendants((node: any, offset: number) => {
            if (node.isText && index++ === 1200) target = offset + 1;
          });
        ed.commands.setTextSelection(target);
        ed.commands.focus();
      }, where);
      return keystrokeSamples(page, editor);
    };
    const runs = { start: await sample("start"), middle: await sample("middle") };
    await info.attach("list-input-samples", { body: JSON.stringify(runs), contentType: "application/json" });
    for (const run of Object.values(runs)) {
      expect(run).toHaveLength(200);
      const sorted = [...run].sort((a, b) => a - b);
      expect(sorted[Math.floor(sorted.length / 2)]).toBeLessThanOrEqual(25);
      expect(sorted[Math.ceil(sorted.length * 0.95) - 1]).toBeLessThanOrEqual(50);
    }
  });
});

// Card RP-4: a long list item continues on the next page (a line break inside
// its paragraph), a break may fall between the blocks of an item, and a nested
// list breaks between its own items.
const LONG_WORDS = ["alpha", "beta", "gamma", "delta", "evidence", "measure", "page"];
const longText = (words: number) => Array.from({ length: words }, (_, i) => LONG_WORDS[i % 7]).join(" ") + ".";
const empties = (n: number) => Array.from({ length: n }, () => para(""));
const listOf = (...items: unknown[]) => ({ type: "bulletList", content: items });
const itemOf = (...blocks: unknown[]) => ({ type: "listItem", content: blocks });

/**
 * Builds `build(n)` for n = from..to and returns the first n whose page shows what `found` reports (it
 * returns anything truthy). The page view is already on; the caller checks `pageStartsOk` on the result.
 */
async function scanFor<T>(page: Page, build: (n: number) => unknown[], from: number, to: number, found: () => Promise<T | null | false>) {
  for (let n = from; n <= to; n++) {
    await setDoc(page, build(n));
    const hit = await found();
    if (hit) return { n, hit };
  }
  return null;
}

/** SAME-DOC (a) to (e) of RP-3's card, for a document whose first `selector` spacer is already drawn. */
async function sameDoc(page: Page, selector: string) {
  const countBefore = await spacerCount(page);
  const original = await docJson(page);
  const { from, to } = await aroundSpacer(page, selector);
  expect(to).toBeGreaterThan(from);
  await setPageView(page, false);
  expect(await docJson(page)).toEqual(original);
  await expect.poll(() => spacerCount(page)).toBe(0);
  const savedOff = await typingScript(page, from);
  await setPageView(page, true);
  await settle(page);
  const savedOn = await typingScript(page, from);
  // The keystroke really landed in what was saved (not a comparison of two untouched entries).
  expect(savedOn).not.toEqual(await savedEntry(page));
  expect(savedOn).toEqual(savedOff);
  expect(await docJson(page)).toEqual(original);
  expect(await spacerCount(page)).toBe(countBefore);
  await selectRange(page, from, to);
  const clipOn = await clipboardOf(page);
  expect(clipOn.html).not.toContain("page-spacer");
  expect(clipOn.text.length).toBeGreaterThan(5);
  await setPageView(page, false);
  await selectRange(page, from, to);
  expect((await clipboardOf(page)).text).toBe(clipOn.text);
  await setPageView(page, true);
  await settle(page);
  await cutAndDeleteUndo(page, from, to, original);
  await selectRange(page, from);
  const before = await spacerCount(page);
  await page.keyboard.type("q");
  await settle(page);
  await page.keyboard.press("ControlOrMeta+z");
  await settle(page);
  expect(await docJson(page)).toEqual(original);
  expect(await spacerCount(page)).toBe(before);
  expect(before).toBe(countBefore);
}

/** How many text lines of the paragraph hold text before and after the inline spacer in it. */
const linesAroundInline = (page: Page) =>
  editorOf(page).evaluate((el: HTMLElement) => {
    const spacer = el.querySelector<HTMLElement>("li p .page-spacer[data-inline]");
    if (!spacer) return null;
    const p = spacer.closest("p")!;
    const range = document.createRange();
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    const above = new Set<number>();
    const below = new Set<number>();
    let seen = false;
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      if (spacer.contains(node)) continue;
      const after = !!(spacer.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING);
      seen ||= after;
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) if (r.height > 0) (after ? below : above).add(Math.round(r.top / 4));
    }
    return { above: above.size, below: below.size, inLi: !!spacer.closest("li") };
  });

test.describe("long items and nested lists across a page break", () => {
  test.use({ viewport: { width: 1240, height: 840 } });

  test("(a) one item of 15 lines continues on the next page: the bullet stays, two lines stay and two go", async ({ page }) => {
    test.setTimeout(300_000);
    await create(page, "Long list item");
    await seedBlocks(page, [para("x")]);
    await setPageView(page, true);
    const build = (n: number) => [...empties(n), listOf(itemOf(para("Short first")), itemOf(para(longText(150))), itemOf(para("Last one")))];
    const found = await scanFor(page, build, 16, 34, async () => (await linesAroundInline(page))?.inLi ? true : null);
    expect(found, "an item split by a line break inside it").not.toBeNull();
    const lines = await linesAroundInline(page);
    expect(lines!.above, "lines kept above the break").toBeGreaterThanOrEqual(2);
    expect(lines!.below, "lines carried below the break").toBeGreaterThanOrEqual(2);
    // The item is still one li with its own marker; its break is inside its paragraph, not before the li.
    expect(await editorOf(page).evaluate((el: HTMLElement) => el.querySelectorAll("ul > li").length)).toBe(3);
    expect(await editorOf(page).evaluate((el: HTMLElement) => el.querySelectorAll("li p > .page-spacer[data-inline]").length)).toBeGreaterThanOrEqual(1);
    expect((await pageStartsOk(page, 1)).ok).toBe(true);
    await stableAfterRemeasure(page, "li p .page-spacer[data-inline]");
    await sameDoc(page, "li p .page-spacer[data-inline]");
  });

  test("(b) an item with a short line and a nested list of 20: the break falls between nested items, the outer bullet stays", async ({ page }) => {
    test.setTimeout(300_000);
    await create(page, "Nested list");
    await seedBlocks(page, [para("x")]);
    await setPageView(page, true);
    const build = (n: number) => [...empties(n), listOf(itemOf(para("Outer item"), bullets(20)), itemOf(para("Next outer item")))];
    const found = await scanFor(page, build, 18, 34, () =>
      editorOf(page).evaluate((el: HTMLElement) => (el.querySelector("li > ul > .page-spacer[data-nested]") ? true : null)),
    );
    expect(found, "a break between nested items").not.toBeNull();
    const facts = await editorOf(page).evaluate((el: HTMLElement) => {
      const outer = el.querySelector("ul")!;
      return {
        spacersInOuterList: outer.querySelectorAll(":scope > .page-spacer").length,
        nestedItems: el.querySelectorAll("li > ul > li").length,
        outerItems: el.querySelectorAll("ul > li").length - el.querySelectorAll("li > ul > li").length,
      };
    });
    expect(facts.spacersInOuterList).toBe(0);
    expect(facts.nestedItems).toBe(20);
    expect(facts.outerItems).toBe(2);
    expect((await pageStartsOk(page, 1)).ok).toBe(true);
    await stableAfterRemeasure(page, "li > ul > .page-spacer[data-nested]");
  });

  test("(c) an item with two paragraphs: the break may fall between them", async ({ page }) => {
    test.setTimeout(300_000);
    await create(page, "Two paragraphs");
    await seedBlocks(page, [para("x")]);
    await setPageView(page, true);
    const build = (n: number) => [...empties(n), listOf(...Array.from({ length: 6 }, (_, i) => itemOf(para(`First ${i}`), para(`Second ${i}`))))];
    const found = await scanFor(page, build, 20, 34, () =>
      editorOf(page).evaluate((el: HTMLElement) => {
        const s = el.querySelector<HTMLElement>("li > .page-spacer[data-nested]");
        return s && s.previousElementSibling?.tagName === "P" && s.nextElementSibling?.tagName === "P" ? true : null;
      }),
    );
    expect(found, "a break between the two paragraphs of one item").not.toBeNull();
    expect((await pageStartsOk(page, 1)).ok).toBe(true);
    await stableAfterRemeasure(page, "li > .page-spacer[data-nested]");
    await sameDoc(page, "li > .page-spacer[data-nested]");
  });

  test("(d) an empty item at the break: every page start holds", async ({ page }) => {
    test.setTimeout(300_000);
    await create(page, "Empty items");
    await seedBlocks(page, [para("x")]);
    await setPageView(page, true);
    const items = Array.from({ length: 12 }, (_, i) => itemOf(para(i % 2 ? "" : `Filled ${i}`)));
    let nearEmpty = 0;
    for (let n = 24; n <= 33; n++) {
      await setDoc(page, [...empties(n), listOf(...items)]);
      const starts = await pageStartsOk(page, 1);
      expect(starts.ok, `${n} empty lines: worst ${starts.worst}`).toBe(true);
      nearEmpty += await editorOf(page).evaluate(
        (el: HTMLElement) =>
          [...el.querySelectorAll(".page-spacer")].filter((s) => {
            const li = s.nextElementSibling;
            return li?.tagName === "LI" && !li.textContent;
          }).length,
      );
    }
    expect(nearEmpty, "a break right before an empty item").toBeGreaterThanOrEqual(1);
  });

  test("(g) a one-line or two-line item at the page bottom moves whole (orphan rule)", async ({ page }) => {
    test.setTimeout(300_000);
    await create(page, "Short items");
    await seedBlocks(page, [para("x")]);
    await setPageView(page, true);
    for (const [label, text] of [["one line", "One line item"], ["two lines", longText(22)]] as const) {
      let broken = 0;
      for (let n = 24; n <= 31; n++) {
        await setDoc(page, [...empties(n), listOf(...Array.from({ length: 12 }, (_, i) => itemOf(para(`${text} ${i}`))))]);
        const inline = await spacerCount(page, "li p .page-spacer[data-inline]");
        expect(inline, `${label}, ${n} empty lines: inline breaks`).toBe(0);
        expect((await pageStartsOk(page, 1)).ok, `${label}, ${n}`).toBe(true);
        if (await spacerCount(page, "ul > .page-spacer")) broken++;
      }
      expect(broken, `${label}: runs where a page breaks inside the list`).toBeGreaterThan(0);
    }
  });

  test("(f) the checks hold at the toolbar zoom 100 and 150", async ({ page }) => {
    test.setTimeout(300_000);
    await create(page, "Zoom long items");
    await seedBlocks(page, [para("x")]);
    await setPageView(page, true);
    const build = (n: number) => [...empties(n), listOf(itemOf(para("Short first")), itemOf(para("Outer"), bullets(20)), itemOf(para(longText(150))))];
    for (const zoom of [100, 150]) {
      await setZoom(page, zoom);
      await setDoc(page, build(22));
      expect(await spacerCount(page), `zoom ${zoom}`).toBeGreaterThanOrEqual(1);
      const starts = await pageStartsOk(page, 1);
      expect(starts.ok, `zoom ${zoom}: worst ${starts.worst}`).toBe(true);
      await stableAfterRemeasure(page, ".page-spacer");
    }
  });
});
