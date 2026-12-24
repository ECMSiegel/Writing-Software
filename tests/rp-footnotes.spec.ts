import { test, expect, type Page } from "@playwright/test";
import { create, measurePages, para, setPageView, settle } from "./pages-helpers";
import { boundariesOf, clipboardOf, docJson, savedEntry, selectRange } from "./rp-helpers";

// Part RP, card RP-15: footnote space is sized page by page. A page without a
// note uses its whole text area; a page with notes reserves exactly what its
// own notes need. The plan is `data-footnote-reserves` ("72,0,60") on
// `.editor-paper`, written by `useFootnoteLayout` from the plugin's state.

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true }).first();

type Note = { id: string; text: string };

/** One short line of text per paragraph: a page holds about 30 of them, and no paragraph ever splits. */
const lines = (count: number) => Array.from({ length: count }, (_, i) => para(`Line ${i + 1} of the page test`));

/** A copy of `blocks` where block `at` also carries a reference to note `id`. */
const withRefs = (blocks: any[], refs: [at: number, id: string][]) =>
  blocks.map((block, i) => {
    const mine = refs.filter(([at]) => at === i);
    if (!mine.length) return block;
    return { ...block, content: [...block.content, ...mine.map(([, id]) => ({ type: "footnoteReference", attrs: { id } }))] };
  });

/** Puts `blocks` in every section and `footnotes` in the project's research data, then reloads. */
async function seedWithNotes(page: Page, blocks: unknown[], footnotes: Note[]) {
  await page.evaluate(
    ({ content, notes }) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const p = JSON.parse(localStorage.getItem(key)!);
      p.entries.forEach((entry: any) => {
        if (entry.kind !== "section") return;
        entry.content = { type: "doc", content };
        entry.text = content
          .map((b: any) => (b.content ?? []).map((c: any) => c.text ?? "").join(""))
          .join("\n");
      });
      p.research = { ...(p.research ?? {}), sources: [], notes: [], footnotes: notes };
      localStorage.setItem(key, JSON.stringify(p));
      localStorage.setItem("personal-word.restoreTabs", "true");
      localStorage.setItem("folio.lastProject", p.id);
      localStorage.setItem("personal-word.prose-check", "false");
    },
    { content: blocks, notes: footnotes },
  );
  await page.reload();
  await expect(editorOf(page)).toBeVisible();
}

async function open(page: Page, blocks: unknown[], notes: Note[]) {
  await seedWithNotes(page, blocks, notes);
  await setPageView(page, true);
  await expect(page.locator(".is-paged").first()).toBeVisible();
  await settle(page);
  await settle(page);
}

/** What the page draws: geometry, the plan, every note block, and the page each top-level block starts on. */
type Read = {
  pitch: number;
  margin: number;
  contentHeight: number;
  reserves: number[];
  /** Page index (from 0) of each top-level block, in document order. */
  blockPage: number[];
  /** Bottom of the lowest block on each page, unzoomed px from the surface top. */
  lastBottom: number[];
  /** Distance from one single-line block's top to the next. */
  step: number;
  notes: { page: number; top: number; height: number; ids: string[] }[];
  sheets: number;
  spacers: number;
};
const read = (page: Page): Promise<Read> =>
  page.evaluate(() => {
    const paper = document.querySelector<HTMLElement>(".editor-paper")!;
    const surface = paper.querySelector<HTMLElement>(".ProseMirror")!;
    const vars = getComputedStyle(paper);
    const num = (name: string) => parseFloat(vars.getPropertyValue(name)) || 0;
    const margin = num("--page-margin");
    const pitch = num("--page-height") + num("--page-gap");
    const contentHeight = num("--page-height") - 2 * margin;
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
    const blockPage = tops.map((t) => Math.max(0, Math.floor((t + 1) / pitch)));
    const lastBottom: number[] = [];
    blocks.forEach((b, i) => {
      lastBottom[blockPage[i]] = Math.max(lastBottom[blockPage[i]] ?? 0, tops[i] + b.offsetHeight);
    });
    const reserves = (paper.dataset.footnoteReserves ?? "").split(",").filter(Boolean).map(Number);
    const notes = [...document.querySelectorAll<HTMLElement>(".page-footnotes")].map((block) => ({
      page: Number(block.getAttribute("aria-label")!.match(/page (\d+)/)![1]) - 1,
      top: block.offsetTop,
      height: block.offsetHeight,
      ids: [...block.querySelectorAll<HTMLElement>("[data-note-id]")].map((row) => row.dataset.noteId!),
    }));
    return {
      pitch,
      margin,
      contentHeight,
      reserves,
      blockPage,
      lastBottom,
      step: tops[1] - tops[0],
      notes,
      sheets: document.querySelectorAll(".page-sheet").length,
      spacers: surface.querySelectorAll(".page-spacer").length,
    };
  });

/** Heights of the note rows in the hidden measuring box, unzoomed px, by note id. */
const measuredNoteHeights = (page: Page): Promise<Record<string, number>> =>
  page.evaluate(() => {
    const paper = document.querySelector<HTMLElement>(".editor-paper")!;
    const zoom = parseFloat(getComputedStyle(paper).zoom) || 1;
    const out: Record<string, number> = {};
    paper
      .querySelectorAll<HTMLElement>(".footnote-measure [data-note-id]")
      .forEach((row) => (out[row.dataset.noteId!] = row.getBoundingClientRect().height / zoom));
    return out;
  });

const firstOf = (blockPage: number[], p: number) => blockPage.indexOf(p);
const lastOf = (blockPage: number[], p: number) => blockPage.lastIndexOf(p);

const long = "A long note that needs several lines to be read in full, with enough words to fill the column more than once over. ".repeat(4);

/** The document of the first cases: notes near the top of pages 0, 1 (two), 2, 4 and 5; page 3 has none. */
async function sixPages(page: Page) {
  const blocks = lines(300);
  await create(page, "Footnote pages");
  await open(page, blocks, []);
  const before = await read(page);
  expect(Math.max(...before.blockPage)).toBeGreaterThanOrEqual(7);
  const at = (p: number, row: number) => firstOf(before.blockPage, p) + row;
  const refs: [number, string][] = [
    [at(0, 3), "n0"],
    [at(1, 3), "n1a"],
    [at(1, 6), "n1b"],
    [at(2, 3), "n2"],
    [at(4, 3), "n4"],
    [at(5, 3), "n5"],
  ];
  const notes: Note[] = [
    { id: "n0", text: long },
    { id: "n1a", text: "First note of the second page." },
    { id: "n1b", text: "Second note of the second page, a little longer than the first one, so it takes two lines." },
    { id: "n2", text: "A note on the third page." },
    { id: "n4", text: "A note on the fifth page." },
    { id: "n5", text: "A note on the sixth page." },
  ];
  await open(page, withRefs(blocks, refs), notes);
  return { before, notes, blocks, refs };
}

test.describe("footnote space per page", () => {
  test.use({ viewport: { width: 1240, height: 840 } });

  test("(a) a page without a note uses its whole text area", async ({ page }) => {
    test.setTimeout(180_000);
    await sixPages(page);
    const g = await read(page);
    // Page 3 (index 3) holds no reference. Its last line must end within one line of the page's text limit;
    // with one reserve for the whole section it stopped as short as the tallest page's notes.
    const limit = 3 * g.pitch + g.contentHeight;
    expect(g.lastBottom[3]).toBeLessThanOrEqual(limit + 1);
    expect(limit - g.lastBottom[3]).toBeLessThanOrEqual(g.step);
    expect(g.notes.filter((n) => n.page === 3)).toEqual([]);
    expect(g.reserves[3] ?? 0).toBe(0);
  });

  test("(b) every note block sits at its own page's reserve, and no text runs under it", async ({ page }) => {
    test.setTimeout(180_000);
    await sixPages(page);
    const g = await read(page);
    expect(g.notes.map((n) => n.page)).toEqual([0, 1, 2, 4, 5]);
    for (const n of g.notes) {
      expect(g.reserves[n.page], `reserve of page ${n.page}`).toBeGreaterThan(0);
      const expected = n.page * g.pitch + g.margin + g.contentHeight - g.reserves[n.page] + 8;
      expect(Math.abs(n.top - expected), `top of the notes on page ${n.page}`).toBeLessThanOrEqual(1);
    }
    for (let p = 0; p < g.lastBottom.length; p++) {
      const limit = p * g.pitch + g.contentHeight - (g.reserves[p] ?? 0);
      expect(g.lastBottom[p], `last line of page ${p}`).toBeLessThanOrEqual(limit + 1);
    }
    // The page with the tallest notes reserves more than a page with a short one.
    expect(g.reserves[0]).toBeGreaterThan(g.reserves[2]);
  });

  test("(c) a reference whose note does not fit moves to the next page, and its note with it", async ({ page }) => {
    test.setTimeout(180_000);
    const blocks = lines(200);
    await create(page, "Footnote moves");
    await open(page, blocks, []);
    const before = await read(page);
    const last = lastOf(before.blockPage, 1);
    expect(before.blockPage[last]).toBe(1);
    await open(page, withRefs(blocks, [[last, "tall"]]), [{ id: "tall", text: long }]);
    const g = await read(page);
    expect(g.blockPage[last], "the line moved on").toBe(2);
    expect(g.notes.map((n) => n.page)).toEqual([2]);
    expect(g.notes[0].ids).toEqual(["tall"]);
    expect(g.reserves[1] ?? 0, "the page it left has no note space").toBe(0);
    expect(g.reserves[2]).toBeGreaterThan(0);
    // The page it left is not left short: its text runs to its limit as before.
    expect(g.lastBottom[1]).toBeGreaterThanOrEqual(1 * g.pitch + g.contentHeight - 2 * g.step);
  });

  test("(d) two notes on one page add", async ({ page }) => {
    test.setTimeout(180_000);
    await sixPages(page);
    const g = await read(page);
    const heights = await measuredNoteHeights(page);
    expect(g.notes.find((n) => n.page === 1)!.ids).toEqual(["n1a", "n1b"]);
    expect(Math.abs(g.reserves[1] - (heights.n1a + heights.n1b + 12))).toBeLessThanOrEqual(1);
    expect(Math.abs(g.reserves[2] - (heights.n2 + 12))).toBeLessThanOrEqual(1);
    expect(g.reserves[1]).toBeGreaterThan(g.reserves[2]);
  });

  test("(f) the page count in the footer, the sheets and the plugin agree", async ({ page }) => {
    test.setTimeout(180_000);
    await sixPages(page);
    const g = await read(page);
    expect(g.spacers + 1).toBeGreaterThanOrEqual(7);
    expect(g.sheets).toBe(g.spacers + 1);
    await expect(page.getByLabel("Page count")).toContainText(`of ${g.spacers + 1}`);
  });

  test("(g) the notes change nothing in the document (SAME-DOC a, b and d)", async ({ page }) => {
    test.setTimeout(180_000);
    await sixPages(page);
    const original = await docJson(page);
    const countBefore = (await boundariesOf(page)).length;
    expect(countBefore).toBeGreaterThanOrEqual(6);

    // (a) the same document with page view off.
    await setPageView(page, false);
    expect(await docJson(page)).toEqual(original);
    await expect(page.locator(".page-footnotes")).toHaveCount(0);

    // (b) one typing script leaves the saved entry equal with page view off and on.
    const typingScript = async () => {
      await selectRange(page, 3);
      await page.keyboard.type("x");
      await settle(page);
      const saved = await savedEntry(page);
      await page.keyboard.press("Backspace");
      await settle(page);
      return saved;
    };
    const savedOff = await typingScript();
    await setPageView(page, true);
    await settle(page);
    await settle(page);
    const savedOn = await typingScript();
    expect(savedOn).toEqual(savedOff);
    expect(await docJson(page)).toEqual(original);
    expect((await boundariesOf(page)).length).toBe(countBefore);

    // (d) Cut across a break with a note page on one side, then undo.
    const target = (await boundariesOf(page))[2];
    const from = target.pos - 25;
    const to = target.pos + 25;
    await selectRange(page, from, to);
    const clip = await clipboardOf(page);
    expect(clip.html).not.toContain("page-spacer");
    expect(clip.html).not.toContain("page-footnotes");
    await page.keyboard.press("ControlOrMeta+x");
    await settle(page);
    expect(await docJson(page)).not.toEqual(original);
    await page.keyboard.press("ControlOrMeta+z");
    await settle(page);
    await settle(page);
    expect(await docJson(page)).toEqual(original);
    expect((await boundariesOf(page)).length).toBe(countBefore);
  });

  test("(h) wrapped paragraphs: every reference is drawn on the page its note is on, and no line runs under a note", async ({ page }) => {
    test.setTimeout(180_000);
    // Paragraphs of two to five lines, so many split across a page end. Every second one ends with a
    // reference; every third one has a reference in its middle (on its second or third line).
    const words = ["alpha", "beta", "gamma", "delta", "evidence", "measure", "page"];
    const notes: Note[] = [];
    const blocks = Array.from({ length: 70 }, (_, i) => {
      const text = (n: number) => Array.from({ length: n }, (_, j) => words[(i + j) % 7]).join(" ");
      const count = 28 + (i % 9) * 4;
      const content: any[] = [{ type: "text", text: `P${i} ${text(Math.floor(count / 2))} ` }];
      if (i % 3 === 1) {
        const id = `mid${i}`;
        notes.push({ id, text: `Middle note ${i}. ${i % 6 === 1 ? long : ""}` });
        content.push({ type: "footnoteReference", attrs: { id } });
      }
      content.push({ type: "text", text: `${text(Math.ceil(count / 2))}.` });
      if (i % 2 === 0) {
        const id = `end${i}`;
        notes.push({ id, text: `End note ${i}.` });
        content.push({ type: "footnoteReference", attrs: { id } });
      }
      return { type: "paragraph", content };
    });
    await create(page, "Footnotes in wrapped paragraphs");
    await open(page, blocks, notes);
    await expect.poll(async () => (await read(page)).reserves.length, { timeout: 30_000 }).toBeGreaterThan(5);
    await settle(page);
    const g = await read(page);
    expect(await page.locator(".page-spacer[data-inline]").count(), "some paragraphs split").toBeGreaterThan(3);
    const where = await editorOf(page).evaluate((surface: HTMLElement) => {
      const paper = surface.closest<HTMLElement>(".editor-paper")!;
      const zoom = parseFloat(getComputedStyle(paper).zoom) || 1;
      const vars = getComputedStyle(paper);
      const pitch = (parseFloat(vars.getPropertyValue("--page-height")) || 0) + (parseFloat(vars.getPropertyValue("--page-gap")) || 0);
      const top = surface.getBoundingClientRect().top;
      const out: Record<string, number> = {};
      surface.querySelectorAll<HTMLElement>("[data-footnote-id]").forEach((el) => {
        const r = el.getBoundingClientRect();
        out[el.dataset.footnoteId!] = Math.floor(((r.top + r.height / 2 - top) / zoom + 1) / pitch);
      });
      return out;
    });
    const placed: Record<string, number> = {};
    for (const n of g.notes) for (const id of n.ids) placed[id] = n.page;
    expect(Object.keys(where).length).toBe(notes.length);
    const wrong = Object.keys(where).filter((id) => placed[id] !== where[id]);
    expect(wrong.map((id) => `${id}: drawn on page ${where[id]}, note on ${placed[id]}`)).toEqual([]);
    expect((await measurePages(editorOf(page))).crossings).toEqual([]);
  });

  test("(i) lengthening a note makes its page keep more room, and the text above it makes way", async ({ page }) => {
    test.setTimeout(180_000);
    await sixPages(page);
    const before = await read(page);
    const block = page.locator('.page-footnotes[aria-label$="page 3"]');
    await block.locator(".footnote-body").first().click();
    const box = block.locator("textarea");
    await expect(box).toBeVisible();
    await box.fill(long);
    await expect
      .poll(async () => (await read(page)).reserves[2], { timeout: 10_000 })
      .toBeGreaterThan(before.reserves[2] + 30);
    await settle(page);
    const after = await read(page);
    const limit = 2 * after.pitch + after.contentHeight - after.reserves[2];
    expect(after.lastBottom[2]).toBeLessThanOrEqual(limit + 1);
    // Pages that do not hold this note keep their own space.
    expect(after.reserves[0]).toBeCloseTo(before.reserves[0], 0);
  });

  test("shots: a page without notes and a page with two, light and dark", async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    await sixPages(page);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await settle(page);
      for (const [name, anchor] of [
        ["two-notes", page.locator('.page-footnotes[aria-label$="page 2"]')],
        // The spacer that starts page index 4 sits under the end of page index 3, which holds no note.
        ["no-notes", page.locator(".page-spacer").nth(3)],
      ] as const) {
        await anchor.scrollIntoViewIfNeeded();
        await settle(page);
        await page.screenshot({ path: testInfo.outputPath(`rp15-${name}-${scheme}.png`) });
      }
    }
  });
});

/** Waits for `count` animation frames. */
const frames = (page: Page, count: number) =>
  page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        const tick = (left: number) => (left <= 0 ? resolve() : requestAnimationFrame(() => tick(left - 1)));
        tick(n);
      }),
    count,
  );

/**
 * From now on, on every animation frame, records what the page draws: the spacers (page, height, split), the
 * top of every note block and the plan on the paper. `stop` returns the signatures in order, one per frame.
 */
const startSampler = (page: Page) =>
  page.evaluate(() => {
    const w = window as any;
    const signatures: string[] = [];
    let on = true;
    const half = (n: number) => Math.round(n * 2) / 2;
    const signature = () => {
      const spacers = [...document.querySelectorAll<HTMLElement>(".page-spacer")]
        .map((s) => `${s.dataset.page}:${half(parseFloat(s.style.height) || 0)}:${half(Number(s.dataset.split))}`)
        .join("|");
      const notes = [...document.querySelectorAll<HTMLElement>(".page-footnotes")]
        .map((b) => `${b.getAttribute("aria-label")}@${b.offsetTop}`)
        .join("|");
      return `${spacers}#${notes}#${document.querySelector(".editor-paper")?.getAttribute("data-footnote-reserves") ?? ""}`;
    };
    const tick = () => {
      if (!on) return;
      signatures.push(signature());
      requestAnimationFrame(tick);
    };
    w.__stopSampler = () => {
      on = false;
      return signatures;
    };
    requestAnimationFrame(tick);
  });
const stopSampler = (page: Page): Promise<string[]> => page.evaluate(() => (window as any).__stopSampler());

/** Where the document position `at` ("start" or "end" of the paragraph) is, in the last block on page index 2 that holds a reference. */
const caretInLastNoteBlockOfPage = (page: Page, pageIndex: number, at: "start" | "end") =>
  editorOf(page).evaluate(
    (surface: HTMLElement, args: { pageIndex: number; at: string }) => {
      const paper = surface.closest<HTMLElement>(".editor-paper")!;
      const vars = getComputedStyle(paper);
      const pitch = (parseFloat(vars.getPropertyValue("--page-height")) || 0) + (parseFloat(vars.getPropertyValue("--page-gap")) || 0);
      const within = (el: HTMLElement) => {
        let y = 0;
        let node: HTMLElement | null = el;
        while (node && node !== surface) {
          y += node.offsetTop;
          node = node.offsetParent as HTMLElement | null;
        }
        return y;
      };
      let found: HTMLElement | null = null;
      for (const child of surface.children) {
        const el = child as HTMLElement;
        if (el.classList.contains("page-spacer") || !el.querySelector("[data-footnote-id]")) continue;
        if (Math.floor((within(el) + 1) / pitch) === args.pageIndex) found = el;
      }
      if (!found) throw new Error("no paragraph with a reference on that page");
      const view = (surface as any).editor.view;
      return view.posAtDOM(found, args.at === "start" ? 0 : found.childNodes.length) as number;
    },
    { pageIndex, at },
  );

/** Paragraphs of two to five lines, a reference in the middle of every third and at the end of every second. */
function wrappedDoc(count: number) {
  const words = ["alpha", "beta", "gamma", "delta", "evidence", "measure", "page"];
  const notes: Note[] = [];
  const blocks = Array.from({ length: count }, (_, i) => {
    const text = (n: number) => Array.from({ length: n }, (_, j) => words[(i + j) % 7]).join(" ");
    const size = 28 + (i % 9) * 4;
    const content: any[] = [{ type: "text", text: `P${i} ${text(Math.floor(size / 2))} ` }];
    if (i % 3 === 1) {
      notes.push({ id: `mid${i}`, text: `Middle note ${i}.` });
      content.push({ type: "footnoteReference", attrs: { id: `mid${i}` } });
    }
    content.push({ type: "text", text: `${text(Math.ceil(size / 2))}.` });
    if (i % 2 === 0) {
      notes.push({ id: `end${i}`, text: `End note ${i}.` });
      content.push({ type: "footnoteReference", attrs: { id: `end${i}` } });
    }
    return { type: "paragraph", content };
  });
  return { blocks, notes };
}

test.describe("footnote space per page: steadiness and cost", () => {
  test.use({ viewport: { width: 1240, height: 840 } });

  test("(a) no flicker: edits next to a reference near a page end leave at most two drawn states", async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    const { blocks, notes } = wrappedDoc(70);
    await create(page, "Footnote flicker");
    await open(page, blocks, notes);
    await expect.poll(async () => (await read(page)).reserves.length, { timeout: 30_000 }).toBeGreaterThan(5);
    await settle(page);
    const runs: Record<string, string[]> = {};
    for (const [name, at, keys] of [
      ["letter and Backspace at the start", "start", ["x", "Backspace"]],
      ["space and Backspace at the end", "end", [" ", "Backspace"]],
    ] as const) {
      const pos = await caretInLastNoteBlockOfPage(page, 2, at);
      await selectRange(page, pos);
      await settle(page);
      await startSampler(page);
      for (let i = 0; i < 20; i++) {
        await page.keyboard.press(keys[i % 2]);
        await frames(page, 40);
      }
      runs[name] = await stopSampler(page);
      const distinct = [...new Set(runs[name])];
      expect(runs[name].length, `frames sampled for ${name}`).toBeGreaterThanOrEqual(800);
      expect(distinct.length, `distinct drawn states for ${name}`).toBeLessThanOrEqual(2);
      // A state never comes back after a different one except between the two edits' own states.
      const order = runs[name].filter((sig, i) => i === 0 || sig !== runs[name][i - 1]);
      for (let i = 2; i < order.length; i++) expect(order[i], `state sequence for ${name}`).toBe(order[i - 2]);
    }
    await testInfo.attach("distinct-states", {
      body: JSON.stringify(Object.fromEntries(Object.entries(runs).map(([k, v]) => [k, { frames: v.length, distinct: new Set(v).size }]))),
      contentType: "application/json",
    });
  });

  test("(b) cost: a 29,000-word section with about 130 notes meets the keystroke budget", async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    const words = ["alpha", "beta", "gamma", "delta", "evidence", "measure", "page"];
    const notes: Note[] = [];
    const blocks: any[] = [];
    for (let i = 0; i < 640; i++) {
      if (i % 12 === 0) blocks.push({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: `Heading ${i / 12 + 1}` }] });
      const content: any[] = [
        { type: "text", text: `P${i} ` + Array.from({ length: 28 + (i % 9) * 4 }, (_, j) => words[(i + j) % 7]).join(" ") + "." },
      ];
      if (i % 5 === 2) {
        notes.push({ id: `cost-${i}`, text: `Note ${i}.` });
        content.push({ type: "footnoteReference", attrs: { id: `cost-${i}` } });
      }
      blocks.push({ type: "paragraph", content });
    }
    await create(page, "Footnote cost");
    await open(page, blocks, notes);
    const editor = editorOf(page);
    await expect.poll(() => page.locator(".page-spacer").count(), { timeout: 60_000 }).toBeGreaterThan(40);
    // Note blocks exist with the old shared reserve as well, so this case can be run on both.
    await expect.poll(() => page.locator(".page-footnotes").count(), { timeout: 60_000 }).toBeGreaterThan(20);
    expect(notes.length).toBeGreaterThan(120);
    const sample = async (where: "start" | "middle") => {
      await editor.evaluate((element: any, place: string) => {
        const ed = element.editor;
        let target = 3;
        let index = 0;
        if (place === "middle")
          ed.state.doc.forEach((_node: any, offset: number) => {
            if (index++ === Math.floor(ed.state.doc.childCount / 2)) target = offset + 3;
          });
        ed.commands.setTextSelection(target);
        ed.commands.focus();
        const sync: number[] = [];
        let started: number | null = null;
        (window as any).__costSamples = sync;
        const key = (event: KeyboardEvent) => {
          if (event.key === "x") started = performance.now();
        };
        const update = () => {
          if (started !== null) {
            sync.push(performance.now() - started);
            started = null;
          }
        };
        element.addEventListener("keydown", key);
        ed.on("update", update);
        (window as any).__stopCost = () => {
          element.removeEventListener("keydown", key);
          ed.off("update", update);
        };
      }, where);
      await editor.pressSequentially("x".repeat(200));
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 200)))));
      return page.evaluate(() => {
        (window as any).__stopCost();
        return (window as any).__costSamples as number[];
      });
    };
    const start = await sample("start");
    const middle = await sample("middle");
    await testInfo.attach("cost-input-samples", { body: JSON.stringify({ notes: notes.length, start, middle }), contentType: "application/json" });
    const figures = (run: number[]) => {
      const sorted = [...run].sort((a, b) => a - b);
      return { median: sorted[Math.floor(sorted.length / 2)], p95: sorted[Math.ceil(sorted.length * 0.95) - 1] };
    };
    console.log(`RP16-COST ${JSON.stringify({ notes: notes.length, start: figures(start), middle: figures(middle) })}`);
    for (const run of [start, middle]) {
      expect(run).toHaveLength(200);
      expect(figures(run).median).toBeLessThanOrEqual(25);
      expect(figures(run).p95).toBeLessThanOrEqual(50);
    }
  });

  test("(c) typing in a note changes its page's reserve in a frame or two and moves no other page", async ({ page }) => {
    test.setTimeout(180_000);
    await sixPages(page);
    const before = await read(page);
    const tops = (g: Read) => Object.fromEntries(g.notes.map((n) => [n.page, n.top]));
    const block = page.locator('.page-footnotes[aria-label$="page 3"]');
    await block.locator(".footnote-body").first().click();
    const box = block.locator("textarea");
    await expect(box).toBeVisible();
    await settle(page);
    // A little longer: one more line at most, so the reference stays on its page. The text is set and the frames
    // are counted in the same page task, so the count starts at the edit itself.
    const took = await box.evaluate(
      (el: HTMLTextAreaElement, args: { text: string; start: number }) =>
        new Promise<number>((resolve, reject) => {
          const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
          set.call(el, args.text);
          el.dispatchEvent(new Event("input", { bubbles: true }));
          let n = 0;
          const tick = () => {
            const reserves = (document.querySelector(".editor-paper")?.getAttribute("data-footnote-reserves") ?? "").split(",").map(Number);
            if (Math.abs(reserves[2] - args.start) > 0.5) resolve(n);
            else if (++n > 120) reject(new Error("the reserve did not change"));
            else requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }),
      {
        text: "A note on the third page, now long enough that it needs a second line of its own to be read in full, whatever typeface it is set in.",
        start: before.reserves[2],
      },
    );
    console.log(`RP16-NOTE-EDIT frames until the reserve changed: ${took}`);
    expect(took).toBeLessThanOrEqual(3);
    await settle(page);
    const after = await read(page);
    expect(after.reserves[2]).toBeGreaterThan(before.reserves[2] + 5);
    for (const p of [0, 1, 3, 4, 5]) {
      expect(after.reserves[p], `reserve of page ${p}`).toBeCloseTo(before.reserves[p], 0);
      expect(tops(after)[p], `notes of page ${p}`).toBe(tops(before)[p]);
    }
  });

  test("(d) a note longer than half a page sets the hint, takes no more than half, and the pages still end", async ({ page }) => {
    test.setTimeout(180_000);
    const blocks = lines(200);
    await create(page, "Footnote too long");
    await open(page, blocks, []);
    const plain = await read(page);
    const at = firstOf(plain.blockPage, 1) + 3;
    await open(page, withRefs(blocks, [[at, "huge"]]), [{ id: "huge", text: long.repeat(8) }]);
    await expect(page.getByRole("status").filter({ hasText: "A footnote is too long to fit on its page." })).toBeVisible();
    await settle(page);
    const g = await read(page);
    const page1 = g.notes.find((n) => n.ids.includes("huge"))!;
    expect(g.reserves[page1.page]).toBeLessThanOrEqual(g.contentHeight / 2 + 1);
    expect(g.sheets).toBe(g.spacers + 1);
    expect(g.sheets).toBeLessThan(40);
  });
});
