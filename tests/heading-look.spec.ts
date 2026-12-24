// G5: headings are 20, 16 and 14 points and start regular, so bold, italic and underline go on and off in them as on any text.
import { expect, test, type Page } from "@playwright/test";
import { closeSettings, openSettings } from "./helpers/settings";
import { create, para, seedBlocks, setPageView, settle } from "./pages-helpers";

const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const surface = ".writing-surface.ProseMirror";

const heading = (level: number, text: string, extra: unknown[] = []) => ({
  type: "heading",
  attrs: { level },
  content: [{ type: "text", text }, ...extra],
});

const basics = [heading(1, "One head"), heading(2, "Two head"), heading(3, "Three head"), para("Body words.")];

/** The computed look of the element that holds the first words matched by `selector`, as ratios of the paragraph's size. */
const look = (page: Page, selector: string) =>
  page.locator(surface).evaluate((root, sel) => {
    const el = root.querySelector<HTMLElement>(sel as string)!;
    const fs = parseFloat(getComputedStyle(root.querySelector("p")!).fontSize);
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const holder = walker.nextNode()!.parentElement!;
    const style = getComputedStyle(holder);
    const box = getComputedStyle(el);
    return {
      size: parseFloat(box.fontSize) / fs,
      weight: Number(style.fontWeight),
      italic: style.fontStyle,
      underline: style.textDecorationLine,
      above: parseFloat(box.marginTop) / fs,
      below: parseFloat(box.marginBottom),
    };
  }, selector);

/** Selects the whole of the block `nth` (0 based) through the editor. */
async function selectBlock(page: Page, nth: number) {
  await editor(page).evaluate((el: any, index) => {
    let pos = 0;
    let found = -1;
    el.editor.state.doc.forEach((node: any, offset: number, i: number) => {
      if (i === index) {
        pos = offset;
        found = node.content.size;
      }
    });
    el.editor.chain().focus().setTextSelection({ from: pos + 1, to: pos + 1 + found }).run();
  }, nth);
  await expect(editor(page)).toBeFocused();
}

/** The toolbar button, wherever the bar's width has put it. */
async function barButton(page: Page, name: string) {
  const button = page.getByRole("button", { name: new RegExp(`^${name} \\(`) });
  if (!(await button.count())) await page.getByRole("button", { name: "More formatting", exact: true }).click();
  return button;
}

const sizeBox = (page: Page) => page.getByRole("spinbutton", { name: "Font size" });

/** A new project, its text replaced by `blocks`. */
async function open(page: Page, title: string, blocks: unknown[], template = "Blank") {
  if (template === "Blank") await create(page, title);
  else {
    await page.goto("/");
    await page.getByRole("button", { name: "Start new project" }).click();
    await page.getByRole("button", { name: new RegExp(`^${template}`) }).click();
    await page.getByLabel("Project title").fill(title);
    await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  }
  await seedBlocks(page, blocks);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("headings 1 to 3 are 20, 16 and 14 points, regular, with nine points above and nothing below", async ({ page }) => {
  await open(page, "Sizes", basics);
  for (const [tag, pt] of [["h1", 20], ["h2", 16], ["h3", 14]] as const) {
    const drawn = await look(page, tag);
    expect(Math.abs(drawn.size - pt / 12), `${tag} size`).toBeLessThan(0.01);
    expect(drawn.weight, `${tag} weight`).toBe(400);
    expect(Math.abs(drawn.above - 0.75), `${tag} space above`).toBeLessThan(0.01);
    expect(drawn.below, `${tag} space below`).toBe(0);
  }
});

test("levels 4, 5 and 6 are the text's size and regular", async ({ page }) => {
  await open(page, "Deep", [heading(4, "Four"), heading(5, "Five"), heading(6, "Six"), para("Body words.")]);
  for (const tag of ["h4", "h5", "h6"]) {
    const drawn = await look(page, tag);
    expect(Math.abs(drawn.size - 1), `${tag} size`).toBeLessThan(0.01);
    expect(drawn.weight, `${tag} weight`).toBe(400);
  }
});

test("bold, italic and underline go on and off in each heading, by key", async ({ page }) => {
  await open(page, "Keys", basics);
  for (const [index, tag] of ["h1", "h2", "h3"].entries()) {
    await selectBlock(page, index);
    await page.keyboard.press("ControlOrMeta+b");
    expect((await look(page, tag)).weight, `${tag} bold`).toBe(700);
    await page.keyboard.press("ControlOrMeta+b");
    expect((await look(page, tag)).weight, `${tag} regular again`).toBe(400);
    await page.keyboard.press("ControlOrMeta+i");
    expect((await look(page, tag)).italic, `${tag} italic`).toBe("italic");
    await page.keyboard.press("ControlOrMeta+i");
    expect((await look(page, tag)).italic, `${tag} upright again`).toBe("normal");
    await page.keyboard.press("ControlOrMeta+u");
    expect((await look(page, tag)).underline, `${tag} underlined`).toContain("underline");
    await page.keyboard.press("ControlOrMeta+u");
    expect((await look(page, tag)).underline, `${tag} plain again`).toBe("none");
  }
});

test("the B, I and U buttons switch a heading and say what it has", async ({ page }) => {
  await open(page, "Buttons", basics);
  const cases = [
    ["Bold", (d: Awaited<ReturnType<typeof look>>) => d.weight === 700],
    ["Italic", (d: Awaited<ReturnType<typeof look>>) => d.italic === "italic"],
    ["Underline", (d: Awaited<ReturnType<typeof look>>) => d.underline.includes("underline")],
  ] as const;
  for (const [name, shows] of cases) {
    await selectBlock(page, 0);
    const button = await barButton(page, name);
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await button.click();
    await expect.poll(async () => shows(await look(page, "h1"))).toBe(true);
    await expect(await barButton(page, name)).toHaveAttribute("aria-pressed", "true");
    await (await barButton(page, name)).click();
    await expect.poll(async () => shows(await look(page, "h1"))).toBe(false);
    await expect(await barButton(page, name)).toHaveAttribute("aria-pressed", "false");
  }
});

test("the Font size box reads the size that is drawn", async ({ page }) => {
  await open(page, "Box", basics);
  for (const [index, shown] of ["20", "16", "14", "12"].entries()) {
    await selectBlock(page, index);
    await expect(sizeBox(page)).toHaveValue(shown);
  }
  await selectBlock(page, 0);
  await editor(page).evaluate((el: any) => el.editor.chain().setMark("textFormat", { fontSize: "18pt" }).run());
  await expect(sizeBox(page)).toHaveValue("18");
});

test("a Chicago project keeps its headings at the text's size and bold", async ({ page }) => {
  await open(page, "Chicago heads", basics, "Chicago");
  for (const [index, tag] of ["h1", "h2", "h3"].entries()) {
    const drawn = await look(page, tag);
    expect(Math.abs(drawn.size - 1), `${tag} size`).toBeLessThan(0.01);
    expect(drawn.weight, `${tag} weight`).toBe(700);
    await selectBlock(page, index);
    await expect(sizeBox(page)).toHaveValue("12");
  }
  // The look is not a mark: B is off, and switching it on and off says so while the heading stays bold.
  await selectBlock(page, 0);
  const bold = await barButton(page, "Bold");
  await expect(bold).toHaveAttribute("aria-pressed", "false");
  await bold.click();
  await expect(await barButton(page, "Bold")).toHaveAttribute("aria-pressed", "true");
  await (await barButton(page, "Bold")).click();
  await expect(await barButton(page, "Bold")).toHaveAttribute("aria-pressed", "false");
  expect((await look(page, "h1")).weight).toBe(700);
});

// ---- Page view: a heading with a note number or raised words, and a change of heading look while open.

/** Where every block of the first sheet's text sits, in page coordinates from the top of the first page's text. */
const places = (page: Page) =>
  page.locator(surface).evaluate((root: HTMLElement) => {
    const paper = root.closest<HTMLElement>(".editor-paper")!;
    const vars = getComputedStyle(paper);
    const num = (name: string) => parseFloat(vars.getPropertyValue(name)) || 0;
    const zoom = parseFloat(vars.zoom) || 1;
    const rootRect = root.getBoundingClientRect();
    const ratio = root.offsetWidth ? rootRect.width / root.offsetWidth : 1;
    const scale = Math.abs(ratio - zoom) <= Math.abs(ratio - 1) ? zoom : 1;
    const pitch = num("--page-height") + num("--page-gap");
    const limit = num("--page-height") - num("--page-margin-top") - num("--page-margin-bottom");
    const reserves = (paper.dataset.footnoteReserves || "").split(",").filter(Boolean).map(Number);
    return [...root.children]
      .filter((el) => !el.classList.contains("page-spacer") && el.textContent)
      .map((el) => {
        const r = el.getBoundingClientRect();
        const top = (r.top - rootRect.top) / scale;
        const bottom = (r.bottom - rootRect.top) / scale;
        const sheet = Math.floor((top + 1) / pitch);
        return {
          text: el.textContent!.slice(0, 20),
          tag: el.tagName,
          top: Math.round(top),
          height: Math.round((bottom - top) * 10) / 10,
          sheet,
          pitch,
          fits: bottom <= sheet * pitch + limit - (reserves[sheet] || 0) + 1,
          note: el.querySelector("[data-footnote-id]")?.getAttribute("data-footnote-id") ?? null,
        };
      });
  });

/** The first block of each later page stands at the top of that page's text. */
function expectPagesStartAtTheTop(all: Awaited<ReturnType<typeof places>>) {
  const later = all.filter((b, i) => i > 0 && b.sheet !== all[i - 1].sheet);
  expect(later.length).toBeGreaterThan(1);
  for (const b of later) expect(Math.abs(b.top - b.sheet * b.pitch), `${b.text} starts its page`).toBeLessThanOrEqual(1);
}

async function seedNotes(page: Page, ids: string[]) {
  await page.evaluate((all) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.research = {
      ...(p.research ?? {}),
      sources: [],
      notes: [],
      footnotes: all.map((id) => ({ id, entryId: p.entries[0].id, sourceId: "", location: "", text: `Note ${id}.` })),
    };
    localStorage.setItem(key, JSON.stringify(p));
  }, ids);
  await page.reload();
  await expect(editor(page)).toBeVisible();
}

const raised = { type: "text", text: "2", marks: [{ type: "superscript" }] };
const noteRef = (id: string) => ({ type: "footnoteReference", attrs: { id } });

test("page view: a note number or raised words leave a heading its height, and each heading stays on its page", async ({ page }) => {
  const blocks: unknown[] = [];
  const ids: string[] = [];
  for (let i = 0; i < 12; i++) {
    for (const level of [1, 2, 3]) {
      ids.push(`n${i}-${level}`);
      blocks.push(
        heading(level, `Plain ${i} ${level} `),
        heading(level, `Noted ${i} ${level} `, [noteRef(`n${i}-${level}`)]),
        heading(level, `Raised ${i} ${level} E=mc`, [raised]),
      );
    }
    blocks.push(para(`Words under set ${i} to move the page ends about, one short line.`));
  }
  await open(page, "Measured", blocks);
  await seedNotes(page, ids);
  await setPageView(page, true);
  await expect.poll(() => page.locator(".page-sheet").count()).toBeGreaterThanOrEqual(3);
  await settle(page);
  const all = await places(page);
  for (const level of [1, 2, 3]) {
    const tag = `H${level}`;
    const height = all.find((b) => b.tag === tag && b.text.startsWith("Plain"))!.height;
    for (const b of all.filter((x) => x.tag === tag)) {
      // Raised words keep a heading's height. A note number adds 2 to 3 px to any line it is on, paragraphs too.
      expect(Math.abs(b.height - height), `${b.text} height`).toBeLessThanOrEqual(b.note ? 4 : 1);
    }
  }
  expect(all.filter((b) => !b.fits).map((b) => b.text)).toEqual([]);
  expectPagesStartAtTheTop(all);
  // Every note is drawn on the page its heading is on.
  const drawn = await page.locator(".page-footnotes").evaluateAll((els) =>
    els.map((el) => ({
      sheet: Number(el.getAttribute("aria-label")!.match(/page (\d+)$/)![1]) - 1,
      ids: [...el.querySelectorAll("[data-note-id]")].map((n) => n.getAttribute("data-note-id")),
    })),
  );
  for (const b of all.filter((x) => x.note)) {
    expect(drawn.find((d) => d.ids.includes(b.note))?.sheet, `${b.text} note page`).toBe(b.sheet);
  }
});

async function chooseStyle(page: Page, style: "APA 7" | "Chicago") {
  await openSettings(page, "Writing");
  const row = page.locator('[data-setting="research.citationStyle"]');
  await row.scrollIntoViewIfNeeded();
  await row.getByRole("button", { name: "Citation style" }).click();
  await page.getByRole("option", { name: style, exact: true }).click();
  await closeSettings(page);
}

test("page view: a change of heading look moves the page ends at once, as a reload would draw them", async ({ page }) => {
  const blocks: unknown[] = [];
  for (let i = 0; i < 40; i++) {
    blocks.push(heading(1 + (i % 3), `Head ${i}`), para(`One line under head ${i}.`), para(`A second line under head ${i}.`));
  }
  await open(page, "Switching", blocks);
  await setPageView(page, true);
  await expect.poll(() => page.locator(".page-sheet").count()).toBeGreaterThanOrEqual(3);
  await settle(page);
  const before = await places(page);
  await chooseStyle(page, "APA 7");
  await expect.poll(async () => (await look(page, "h1")).weight).toBe(700);
  await settle(page);
  await settle(page);
  const live = await places(page);
  expect(live.map((b) => b.top)).not.toEqual(before.map((b) => b.top));
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(editor(page)).toBeVisible();
  await expect.poll(() => page.locator(".page-sheet").count()).toBeGreaterThanOrEqual(3);
  await settle(page);
  await settle(page);
  const reloaded = await places(page);
  expect(live.map((b) => [b.text, b.top])).toEqual(reloaded.map((b) => [b.text, b.top]));
  expect(live.filter((b) => !b.fits).map((b) => b.text)).toEqual([]);
  expectPagesStartAtTheTop(live);
});

test("the Bibliography's sheet title is a sheet heading, not an interface title", async ({ page }) => {
  await open(page, "Sheet title", basics, "Chicago");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("complementary", { name: "Project sidebar" }).getByRole("button", { name: "Bibliography", exact: true }).click();
  const title = page.locator(".bibliography-entries h1");
  await expect(title).toBeVisible();
  // Chicago's own look: 12 pt and bold, as in the editor.
  expect(await title.evaluate((el) => [parseFloat(getComputedStyle(el).fontSize), getComputedStyle(el).fontWeight])).toEqual([16, "700"]);
});

// ---- Page view: a heading under a table that ends a page.

/** How far each later page's first block or row stands from the top of its page's text (`drawn`, as in tests/pages.spec.ts). */
const starts = (page: Page) =>
  page.locator(surface).evaluate((root: HTMLElement) => {
    const paper = root.closest<HTMLElement>(".editor-paper")!;
    const vars = getComputedStyle(paper);
    const num = (name: string) => parseFloat(vars.getPropertyValue(name)) || 0;
    const zoom = parseFloat(vars.zoom) || 1;
    const pitch = num("--page-height") + num("--page-gap");
    const margin = num("--page-margin-top") || num("--page-margin");
    const paperTop = paper.getBoundingClientRect().top;
    return [...root.querySelectorAll<HTMLElement>(".page-spacer:not([data-inline])")].map((spacer) => {
      const next = spacer.nextElementSibling!;
      // What stands between the spacer and the first thing drawn: the block's space above, or a table's first row inside its box.
      const row = next.classList.contains("tableWrapper") ? next.querySelector("tr") : null;
      const lead = row ? (row.getBoundingClientRect().top - next.getBoundingClientRect().top) / zoom : parseFloat(getComputedStyle(next).marginTop);
      const drawn = (spacer.getBoundingClientRect().bottom - paperTop) / zoom + lead - ((Number(spacer.dataset.page) - 1) * pitch + margin);
      return {
        page: Number(spacer.dataset.page),
        drawn: Math.round(drawn * 100) / 100,
        next: next.tagName,
        headingUnderTable: /^H\d$/.test(next.tagName) && !!spacer.previousElementSibling?.classList.contains("tableWrapper"),
      };
    });
  });

const off = (all: Awaited<ReturnType<typeof starts>>) => all.filter((s) => Math.abs(s.drawn) > 1);

const table = (rows: number, name: string) => ({
  type: "table",
  content: Array.from({ length: rows }, (_, r) => ({
    type: "tableRow",
    content: [`Cell ${name} ${r}`, "More."].map((text) => ({ type: "tableCell", content: [para(text)] })),
  })),
});

/** Forty sets of a few lines, a table and a heading, so that page ends fall between a table and a heading. */
function tablesThenHeadings(rows: number, make = table) {
  const blocks: unknown[] = [];
  for (let i = 0; i < 40; i++) {
    for (let line = 0; line <= (i * 5) % 4; line++) blocks.push(para(`Set ${i}, line ${line}.`));
    blocks.push(make(rows, String(i)), heading(1 + (i % 3), `Head ${i}`), para(`Words under head ${i}.`));
  }
  return blocks;
}

async function openPaged(page: Page, title: string, blocks: unknown[]) {
  await open(page, title, blocks);
  await setPageView(page, true);
  await expect.poll(() => page.locator(".page-sheet").count()).toBeGreaterThanOrEqual(8);
  await settle(page);
  await settle(page);
}

test("page view: a heading under a table that ends a page starts at the top, and stays while typing", async ({ page }) => {
  await openPaged(page, "Three rows", tablesThenHeadings(3));
  const first = await starts(page);
  expect(first.filter((s) => s.headingUnderTable).length).toBeGreaterThan(0);
  expect(off(first)).toEqual([]);
  await typeAndCheck(page);
});

async function typeAndCheck(page: Page) {
  await editor(page).evaluate((el: any) => el.editor.chain().focus().setTextSelection(3).run());
  await expect(editor(page)).toBeFocused();
  for (const letter of "abc") {
    await page.keyboard.type(letter);
    await settle(page);
    expect(off(await starts(page)), `after ${letter}`).toEqual([]);
  }
}

/** A table whose two rows are tied by one cell that spans both, so it is measured as one piece. */
const tied = () => {
  const cell = (text: string, rowspan = 1) => ({ type: "tableCell", attrs: { colspan: 1, rowspan, colwidth: null }, content: [para(text)] });
  return { type: "table", content: [{ type: "tableRow", content: [cell("Tied", 2), cell("Above.")] }, { type: "tableRow", content: [cell("Below.")] }] };
};

test("page view: the same under a one-row table and a merged-cell table, which are each one piece", async ({ page }) => {
  // Each page of the seed ends a few lines differently, so that some put the table's end and the heading astride its foot.
  const blocks: unknown[] = [];
  for (const make of [() => table(1, "one"), tied]) {
    for (const level of [1, 2, 3]) {
      for (let lines = 28; lines <= 32; lines++) {
        for (let line = 0; line < lines; line++) blocks.push(para(`Line ${line}.`));
        blocks.push(make(), heading(level, "Head"), para("Words."), para("More words."), { type: "pageBreak" });
      }
    }
  }
  await openPaged(page, "One piece", blocks);
  const first = await starts(page);
  expect(first.filter((s) => s.headingUnderTable).length).toBeGreaterThan(1);
  expect(off(first)).toEqual([]);
  await typeAndCheck(page);
});

async function choose(page: Page, id: string, label: string, name: string) {
  await openSettings(page, "Writing");
  const row = page.locator(`[data-setting="${id}"]`);
  await row.scrollIntoViewIfNeeded();
  await row.getByRole("button", { name: label }).click();
  await page.getByRole("option", { name, exact: true }).click();
  await closeSettings(page);
  await settle(page);
  await settle(page);
}

// Cmd+Z does not take either pick back (tried: the face stays), so choosing the old value is the way back.
test("page view: a change of paragraph look or typeface, and back, leaves no page after a table low", async ({ page }) => {
  const words = "alpha beta gamma delta evidence measure page ";
  const blocks: unknown[] = [];
  for (let i = 0; i < 40; i++) blocks.push(para(`Set ${i} ` + words.repeat(1 + (i % 4))), para(`Line ${i}.`), table(3, String(i)), para(`After table ${i}. ` + words.repeat(i % 3)));
  await openPaged(page, "Changes", blocks);
  expect(off(await starts(page))).toEqual([]);
  for (const [id, label, name] of [
    ["page.paragraphLook", "Paragraph look", "Space between paragraphs"],
    ["page.paragraphLook", "Paragraph look", "As today"],
    ["page.exportTypeface", "Document typeface", "Mono (Courier New)"],
    ["page.exportTypeface", "Document typeface", "Sans (Arial)"],
  ]) {
    await choose(page, id, label, name);
    expect(off(await starts(page)), name).toEqual([]);
  }
});

test("page view: a heading under a quote that ends in a table comes back to its page when a line above goes", async ({ page }) => {
  const quote = (inner: unknown) => ({ type: "blockquote", content: [para("Quoted."), inner] });
  const blocks: unknown[] = [];
  for (const make of [() => table(1, "one"), tied])
    for (const level of [1, 2, 3])
      for (let lines = 26; lines <= 31; lines++) {
        for (let line = 0; line < lines; line++) blocks.push(para(`Line ${line}.`));
        blocks.push(quote(make()), heading(level, "Head"), para("Words."), { type: "pageBreak" });
      }
  await openPaged(page, "Quoted tables", blocks);
  const first = await starts(page);
  expect(first.filter((s) => /^H\d$/.test(s.next)).length).toBeGreaterThan(1);
  expect(off(first)).toEqual([]);
  // One more line on every page, then the same lines taken out again: the pages are those of the start.
  const each = (add: boolean) =>
    editor(page).evaluate((el: any, add) => {
      const { state, view } = el.editor;
      const at: [number, number][] = [];
      state.doc.forEach((node: any, pos: number) => { if (node.textContent === (add ? "Line 0." : "Extra.")) at.push([pos, pos + node.nodeSize]); });
      const tr = state.tr;
      for (const [from, to] of at.reverse()) if (add) tr.insert(from, state.schema.nodes.paragraph.create(null, state.schema.text("Extra."))); else tr.delete(from, to);
      view.dispatch(tr);
    }, add);
  await each(true);
  await settle(page);
  await each(false);
  await settle(page);
  expect(await starts(page)).toEqual(first);
});
