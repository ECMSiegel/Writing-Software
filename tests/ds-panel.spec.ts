import { expect, test, type Locator, type Page } from "@playwright/test";
import { openDocumentSetup, runFromPalette, setupButton, setupPanel } from "./helpers/documentSetup";
import { openSettings } from "./helpers/settings";
import { create, dense, seedBlocks } from "./pages-helpers";

// F5: Document setup in the side panel's slot -- every row, its undo, the keyboard, a narrow panel and the icon.

test.use({ viewport: { width: 2560, height: 1440 } });

const row = (page: Page, field: string) => setupPanel(page).locator(`[data-doc-setup-field="${field}"]`);
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true }).first();
const paper = (page: Page) => page.locator(".editor-paper").first();
const pageVar = (page: Page, name: string) => paper(page).evaluate((el, n) => getComputedStyle(el).getPropertyValue(n).trim(), name);
const secondParagraph = (page: Page) => editor(page).locator("p").nth(1);
const style = (target: Locator, prop: string) => target.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);

/** A project with two sections, the first with two paragraphs. */
async function start(page: Page, title: string, settings?: Record<string, unknown>) {
  await create(page, title);
  await page.evaluate((documentSettings) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const words = (...texts: string[]) => ({ type: "doc", content: texts.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) });
    p.entries[0].content = words("The first paragraph of the first part.", "The second paragraph is long enough that it is justified over more than one line of the page when the lines are set that way, and so on.");
    p.entries[0].text = "The first paragraph of the first part.";
    const id = crypto.randomUUID();
    p.entries.push({ ...p.entries[0], id, title: "Second part", text: "More.", content: words("More.") });
    p.order.push(id);
    if (documentSettings) p.documentSettings = { ...p.documentSettings, ...documentSettings };
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", p.id);
  }, settings ?? null);
  await page.reload();
  await expect(editor(page)).toContainText("The first paragraph");
}

/** What the project has stored of the things the rows write. */
const stored = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    return { layout: p.pageLayout ?? {}, doc: p.documentSettings ?? {}, second: p.order[1] as string };
  });
const doc = (page: Page, name: string) => expect.poll(async () => (await stored(page)).doc[name]);
const layout = (page: Page, name: string) => expect.poll(async () => (await stored(page)).layout[name]);

async function choose(page: Page, field: string, option: string) {
  await row(page, field).getByRole("button").click();
  await page.getByRole("option", { name: option, exact: true }).click();
}
async function number(page: Page, field: string, value: string) {
  const box = row(page, field).getByRole("spinbutton");
  await box.fill(value);
  await box.press("Enter");
}
const tick = (page: Page, field: string) => row(page, field).getByRole("checkbox").click();
const write = (page: Page, field: string, value: string) => row(page, field).getByRole("textbox").fill(value);

test("every row changes the page and what is stored", async ({ page }) => {
  await start(page, "Panel rows");
  await openDocumentSetup(page);
  const labels = page.locator(".page-label");

  await choose(page, "margins", "1.5 in");
  await expect.poll(() => pageVar(page, "--page-margin-left")).toBe("144px");
  await layout(page, "margins").toEqual({ top: 144, right: 144, bottom: 144, left: 144 });
  await expect(row(page, "marginLeft")).toHaveCount(0);
  await tick(page, "marginsLinked");
  await layout(page, "marginsLinked").toBe(false);
  for (const [field, side] of [["marginTop", "top"], ["marginRight", "right"], ["marginBottom", "bottom"], ["marginLeft", "left"]]) {
    await expect(row(page, field).locator(".settings-unit"), "Letter counts in inches").toHaveText("in");
    await number(page, field, "1.25");
    await expect.poll(() => pageVar(page, `--page-margin-${side}`)).toBe("120px");
  }
  await layout(page, "margins").toEqual({ top: 120, right: 120, bottom: 120, left: 120 });

  await choose(page, "paper", "A4");
  await expect.poll(async () => parseFloat(await pageVar(page, "--page-width"))).toBeCloseTo(793.7, 0);
  await layout(page, "paper").toBe("a4");
  await expect(row(page, "marginLeft").locator(".settings-unit")).toHaveText("cm");

  const face = await style(secondParagraph(page), "font-family");
  await choose(page, "font", "Mono (Courier New)");
  await doc(page, "font").toBe("mono");
  await expect.poll(() => style(secondParagraph(page), "font-family")).not.toBe(face);
  const size = await style(secondParagraph(page), "font-size");
  await number(page, "fontSize", "18");
  await doc(page, "fontSize").toBe(18);
  await expect.poll(() => style(secondParagraph(page), "font-size")).not.toBe(size);
  const line = await style(secondParagraph(page), "line-height");
  await choose(page, "lineSpacing", "Double");
  await doc(page, "lineSpacing").toBe(2);
  await expect.poll(() => style(secondParagraph(page), "line-height")).not.toBe(line);
  await choose(page, "paragraphs", "First-line indent");
  await doc(page, "paragraphLook").toBe("indent");
  await expect.poll(async () => parseFloat(await style(secondParagraph(page), "text-indent"))).toBeGreaterThan(0);
  await choose(page, "paragraphs", "None");
  await expect.poll(async () => parseFloat(await style(secondParagraph(page), "text-indent"))).toBe(0);
  await tick(page, "hyphenate");
  await doc(page, "hyphenate").toBe(true);
  await expect.poll(async () => (await style(secondParagraph(page), "hyphens")) || (await style(secondParagraph(page), "-webkit-hyphens"))).toBe("auto");

  await write(page, "pageHeaderText", "Running words");
  await doc(page, "pageHeaderText").toBe("Running words");
  await expect(labels.filter({ hasText: "Running words" }).first()).toBeAttached();
  await write(page, "pageFooterText", "Foot words");
  await doc(page, "pageFooterText").toBe("Foot words");
  await expect(page.locator('.page-label[data-footer="true"]').first()).toHaveText("Foot words");
  await tick(page, "pageFirstDifferent");
  await doc(page, "pageFirstDifferent").toBe(true);
  await expect(page.locator('.page-label[data-page="0"]').filter({ hasText: "Running words" })).toHaveCount(0);
  await tick(page, "pageFirstDifferent");
  await write(page, "pageHeaderText", "");

  const numbers = page.locator(".page-label[data-position]");
  await expect(numbers.first()).toBeAttached();
  await tick(page, "pageNumbers");
  await doc(page, "pageNumbers").toBe(false);
  await expect(numbers).toHaveCount(0);
  await expect(row(page, "pageNumberPosition")).toHaveCount(0);
  await tick(page, "pageNumbers");
  await choose(page, "pageNumberPosition", "Top centre");
  await doc(page, "pageNumberPosition").toBe("top-center");
  await expect(page.locator('.page-label[data-position="top-center"]').first()).toBeAttached();
  await choose(page, "pageNumberStyle", "page 3 of 12");
  await doc(page, "pageNumberStyle").toBe("n-of-total");
  await expect(numbers.first()).toHaveText(/^page 1 of \d+$/);
  // Where the body starts shows in exports, not on the writing page.
  await choose(page, "frontMatterEnd", "Second part");
  await doc(page, "frontMatterEnd").toBe((await stored(page)).second);

  await expect(row(page, "lineLength"), "no line length in Page view").toHaveCount(0);
  await tick(page, "pageView");
  await expect(page.locator(".is-paged")).toHaveCount(0);
  await layout(page, "mode").toBe("continuous");
  const own = (await editor(page).boundingBox())!.width;
  await choose(page, "lineLength", "50 characters");
  await layout(page, "lineLength").toBe(50);
  // At this size of Mono, 50 characters are wider than the page's own line.
  await expect.poll(async () => Math.abs((await editor(page).boundingBox())!.width - own)).toBeGreaterThan(20);
  await tick(page, "pageView");
  await expect(page.locator(".is-paged").first()).toBeAttached();

  for (const [field, selector] of [["rulerTop", ".ruler-strip"], ["rulerSide", ".side-ruler"]]) {
    const was = await page.locator(selector).count();
    await tick(page, field);
    await expect.poll(async () => (await page.locator(selector).count()) > 0).toBe(was === 0);
  }
  await expect(page.getByText("More.", { exact: true })).toHaveCount(0);
  await tick(page, "scrollThroughSections");
  await expect(page.getByText("More.", { exact: true })).toBeVisible();
});

/** Where the caret's line stands in the window: the middle of the character after it, in drawn px. */
const caretLine = (page: Page) => page.locator(".writer .ProseMirror").first().evaluate((el) => {
  const { view } = (el as unknown as { editor: { view: { state: { selection: { head: number } }; domAtPos(pos: number, side: number): { node: Node; offset: number } } } }).editor;
  const at = view.state.selection.head;
  const range = document.createRange();
  const [from, to] = [view.domAtPos(at, 1), view.domAtPos(at + 1, -1)];
  range.setStart(from.node, from.offset);
  range.setEnd(to.node, to.offset);
  const box = range.getClientRects()[0];
  return (box.top + box.bottom) / 2;
});

for (const view of ["Page view", "Continuous", "Scroll through sections"]) {
  test(`the line being read stays where it is while the panel changes the page (${view})`, async ({ page }) => {
    await start(page, "Panel line");
    await seedBlocks(page, dense(60));
    await openDocumentSetup(page);
    if (view === "Continuous") await tick(page, "pageView");
    if (view === "Scroll through sections") await tick(page, "scrollThroughSections");
    const writer = page.locator(".writer .ProseMirror").first();
    await expect(writer).toContainText("P30 ");
    await writer.evaluate((el) => {
      const { editor } = el as unknown as { editor: { state: { doc: { descendants(visit: (node: { textContent: string }, pos: number) => boolean): void } }; commands: { setTextSelection(at: number): void } } };
      let at = 0;
      editor.state.doc.descendants((node, pos) => { if (node.textContent.startsWith("P30 ")) at = pos + 2; return false; });
      editor.commands.setTextSelection(at);
      (el as HTMLElement).focus({ preventScroll: true });
      el.querySelectorAll("p")[30].scrollIntoView({ block: "center" });
    });
    const changes: [string, () => Promise<unknown>][] = [
      ["Margins", () => choose(page, "margins", "1.5 in")],
      ["Line spacing", () => choose(page, "lineSpacing", "Single")],
      ["Size", () => number(page, "fontSize", "16")],
      ["Typeface", () => choose(page, "font", "Mono (Courier New)")],
      ["Paragraphs", () => choose(page, "paragraphs", "Space between")],
      ["Paper", () => choose(page, "paper", "A4")],
    ];
    for (const [name, change] of changes) {
      await page.waitForTimeout(500); // page breaks and the hold before it have come to rest
      const was = await caretLine(page);
      await change();
      await page.waitForTimeout(500);
      expect.soft(Math.abs((await caretLine(page)) - was), name).toBeLessThanOrEqual(2);
    }
  });
}

for (const how of ["click", "Enter"] as const) {
  test(`Settings leads from "margin" to the panel at Paper and margins (${how})`, async ({ page }) => {
    await start(page, "Panel from Settings");
    const dialog = await openSettings(page);
    await dialog.getByRole("searchbox", { name: "Search settings" }).fill("margin");
    const pointer = dialog.getByRole("button", { name: "Margins -- in Document setup", exact: true });
    if (how === "click") await pointer.click();
    else await pointer.press("Enter");
    await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
    await expect(setupPanel(page).getByRole("button", { name: "Paper and margins", exact: true })).toHaveAttribute("aria-expanded", "true");
    await expect(row(page, "margins")).toBeInViewport();
    await expect(row(page, "paper").getByRole("button")).toBeFocused();
  });
}

test("Settings leads from \"table of contents\" to the Export box", async ({ page }) => {
  await start(page, "Contents from Settings");
  const dialog = await openSettings(page);
  await dialog.getByRole("searchbox", { name: "Search settings" }).fill("table of contents");
  await dialog.getByRole("button", { name: "Contents -- in Export", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "Contents", exact: true })).toBeInViewport();
});

/** `before` sets the row up; `beforeIsStep` when that is itself a change Undo takes back (Page view is not). */
type Change = { name: string; before?: (page: Page) => Promise<unknown>; beforeIsStep?: boolean; make: (page: Page) => Promise<unknown>; typed?: boolean };
const unlinked = (page: Page) => tick(page, "marginsLinked");
/** Every row that changes the project's own look, each one step of Undo. */
const STEPS: Change[] = [
  { name: "Margins", make: (p) => choose(p, "margins", "1.5 in") },
  { name: "Same on all sides", make: unlinked },
  { name: "a margin's number", before: unlinked, beforeIsStep: true, make: (p) => number(p, "marginLeft", "2"), typed: true },
  { name: "Paper", make: (p) => choose(p, "paper", "A4") },
  { name: "Typeface", make: (p) => choose(p, "font", "Mono (Courier New)") },
  { name: "Size", make: (p) => number(p, "fontSize", "18"), typed: true },
  { name: "Line spacing", make: (p) => choose(p, "lineSpacing", "Double") },
  { name: "Paragraphs", make: (p) => choose(p, "paragraphs", "Space between") },
  { name: "Hyphenate words", make: (p) => tick(p, "hyphenate") },
  { name: "Page header", make: (p) => write(p, "pageHeaderText", "Head"), typed: true },
  { name: "Page footer", make: (p) => write(p, "pageFooterText", "Foot"), typed: true },
  { name: "Different first page", make: (p) => tick(p, "pageFirstDifferent") },
  { name: "Show page numbers", make: (p) => tick(p, "pageNumbers") },
  { name: "Position", make: (p) => choose(p, "pageNumberPosition", "Top centre") },
  { name: "Style", make: (p) => choose(p, "pageNumberStyle", "page 3 of 12") },
  { name: "Body starts at", make: (p) => choose(p, "frontMatterEnd", "Second part") },
  { name: "Line length", before: (p) => tick(p, "pageView"), make: (p) => choose(p, "lineLength", "60 characters") },
];

const UNDO: Record<string, (page: Page, typed: boolean) => Promise<unknown>> = {
  "Cmd+Z": async (page, typed) => {
    // A box being typed in keeps its own undo, so it is left first.
    if (typed) await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press("ControlOrMeta+z");
  },
  "the palette's Undo": (page) => runFromPalette(page, "Undo"),
  "the toolbar's Undo": (page) => page.locator('button.toolbar-icon[aria-label="Undo"]:visible').first().click(),
};

for (const [way, undo] of Object.entries(UNDO)) {
  test(`each row is one step that ${way} takes back`, async ({ page }) => {
    await start(page, "Panel undo");
    await openDocumentSetup(page);
    const saved = () => expect(page.getByText("Saved", { exact: true })).toBeVisible();
    for (const step of STEPS) {
      await step.before?.(page);
      await saved();
      const before = await stored(page);
      await step.make(page);
      await expect.poll(() => stored(page), step.name).not.toEqual(before);
      await saved();
      await undo(page, !!step.typed);
      await expect.poll(() => stored(page), step.name).toEqual(before);
      // What was set up for this row goes back too, so the next row starts from the start.
      if (step.beforeIsStep) {
        await saved();
        const now = await stored(page);
        await undo(page, false);
        await expect.poll(() => stored(page), `${step.name}: its setting up`).not.toEqual(now);
      }
    }
  });
}

test("a typed header is the box's own to undo while in it, and one step once left", async ({ page }) => {
  await start(page, "Panel typing");
  await openDocumentSetup(page);
  const box = row(page, "pageHeaderText").getByRole("textbox");
  await box.click();
  await page.keyboard.type("Siegel");
  await doc(page, "pageHeaderText").toBe("Siegel");
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press("ControlOrMeta+z");
  await expect(box).toHaveValue("");
  await box.click();
  await page.keyboard.type("Other");
  await page.keyboard.press("ControlOrMeta+z");
  // The browser's own undo shortens the text (it may undo in chunks); the project's would empty it whole.
  await expect(box).not.toHaveValue("Other");
  await expect(box).toBeFocused();
});

test("a folded section keeps its controls out of sight and out of the Tab order", async ({ page, browserName }) => {
  await start(page, "Panel folds");
  await openDocumentSetup(page);
  const fold = setupPanel(page).getByRole("button", { name: "Paper and margins", exact: true });
  await fold.click();
  await expect(setupPanel(page).locator("#paper-body")).toHaveCSS("display", "none");
  await fold.focus();
  // WebKit leaves buttons out of the plain Tab order, as the Mac does; Alt takes them in.
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  await expect(setupPanel(page).getByRole("button", { name: "Text", exact: true })).toBeFocused();
});

test("Escape gives the keyboard back to where it was", async ({ page }) => {
  await start(page, "Panel escape");
  // Opened by a click (which in WebKit gives the icon no focus): back to the icon.
  await openDocumentSetup(page);
  await row(page, "hyphenate").getByRole("checkbox").focus();
  await page.keyboard.press("Escape");
  await expect(setupPanel(page)).toHaveCount(0);
  await expect(setupButton(page)).toBeFocused();
  // Opened by key on the icon.
  await page.keyboard.press("Enter");
  await row(page, "hyphenate").getByRole("checkbox").focus();
  await page.keyboard.press("Escape");
  await expect(setupPanel(page)).toHaveCount(0);
  await expect(setupButton(page)).toBeFocused();
  // Opened from the palette while writing: back into the words.
  await editor(page).click();
  await openDocumentSetup(page, "paper");
  await page.keyboard.press("Escape");
  await expect(setupPanel(page)).toHaveCount(0);
  await expect(editor(page)).toBeFocused();
});

test("a section's command opens at it with its first row focused, also when asked again", async ({ page }) => {
  await start(page, "Panel asked");
  for (const [section, title, field] of [
    ["paper", "Paper and margins", "paper"],
    ["text", "Text", "font"],
    ["header-footer", "Header and footer", "pageHeaderText"],
    ["page-numbers", "Page numbers", "pageNumbers"],
    ["writing-view", "Writing view", "pageView"],
  ] as const) {
    await openDocumentSetup(page, section);
    const control = row(page, field).locator("input, button").first();
    await expect(control, `${title}: its row`).toBeFocused();
    // Folded away, then asked for again: it opens again, and the row has the focus again.
    await setupPanel(page).getByRole("button", { name: title, exact: true }).click();
    await expect(control).toBeHidden();
    await openDocumentSetup(page, section);
    await expect(control, `${title}: asked again`).toBeFocused();
    // Asked again with the focus elsewhere in the panel.
    await setupPanel(page).getByRole("button", { name: "Close Document setup" }).focus();
    await openDocumentSetup(page, section);
    await expect(control).toBeFocused();
  }
});

test("'page view' still finds the one row of that name in the palette", async ({ page }) => {
  await start(page, "Panel words");
  await page.keyboard.press("ControlOrMeta+Shift+p");
  await page.getByRole("combobox", { name: "Search commands" }).fill("page view");
  await expect(page.getByRole("dialog", { name: "Command palette" }).getByRole("option")).toHaveText(["Page view"]);
});

/** Lets a case ask for a row without moving the keyboard, as no control on screen can. */
const hook = (page: Page) => page.addInitScript(() => { (window as unknown as { __DOC_SETUP_TEST__: boolean }).__DOC_SETUP_TEST__ = true; });
const request = (page: Page, section: string, field?: string) =>
  page.evaluate(([s, f]) => (window as unknown as { __requestDocumentSetup: (s: string, f?: string) => void }).__requestDocumentSetup(s, f ?? undefined), [section, field ?? null] as const);

test("the same row asked for twice keeps a half-typed number: not written, not lost", async ({ page }) => {
  await hook(page);
  await start(page, "Panel half");
  await openDocumentSetup(page);
  await setupPanel(page).getByRole("button", { name: "Text", exact: true }).click(); // folded, so it opens for the visit only
  await request(page, "text", "fontSize");
  const box = row(page, "fontSize").getByRole("spinbutton");
  await expect(box).toBeFocused();
  await box.fill("1");
  await request(page, "text", "fontSize");
  await page.waitForTimeout(300);
  await expect(box).toBeFocused();
  await expect(box).toHaveValue("1");
  expect((await stored(page)).doc.fontSize ?? 12).toBe(12);
});

for (const size of [{ width: 2560, height: 1440 }, { width: 850, height: 600 }]) {
  test(`opening at a section from a closed slot scrolls nothing outside the panel, ${size.width} wide`, async ({ page }) => {
    await page.setViewportSize(size);
    await hook(page);
    await start(page, "Panel scroll");
    const moved = () =>
      page.evaluate(() => {
        const out: string[] = [];
        if (window.scrollX || window.scrollY) out.push("window");
        for (let el: Element | null = document.querySelector(".research-aside"); el?.parentElement; el = el.parentElement)
          if (el.parentElement.scrollLeft || el.parentElement.scrollTop) out.push(el.parentElement.className);
        return out;
      });
    await page.mouse.click(size.width / 2, size.height / 2); // the mouse was used last, so the panel slides in
    await request(page, "writing-view");
    for (const wait of [0, 60, 300]) {
      await page.waitForTimeout(wait);
      expect(await moved()).toEqual([]);
    }
    await expect(row(page, "pageView")).toBeInViewport();
  });
}

test("at 260 px in a small window every row is in reach, on one left edge, and nothing is cut", async ({ page }) => {
  await page.setViewportSize({ width: 850, height: 600 });
  await start(page, "Panel narrow", { font: "A Very Long Typeface Name Set In Twelve Point Roman" });
  // The stored width of the side panel (settings/defs/page.ts).
  await page.evaluate(() => localStorage.setItem("personal-word.asidePanelWidth", "260"));
  await page.reload();
  await openDocumentSetup(page);
  const panel = setupPanel(page);
  await expect.poll(async () => Math.round((await panel.boundingBox())!.width)).toBe(260);
  // The last row comes into view, whole and with room for its focus ring.
  const last = row(page, "rulerSide").getByRole("checkbox");
  await last.focus();
  const boxes = await last.evaluate((el) => {
    const body = el.closest(".panel-body")!.getBoundingClientRect();
    const own = el.closest("[data-doc-setup-field]")!.getBoundingClientRect();
    const ring = el.getBoundingClientRect();
    return { body: [body.left, body.top, body.right, body.bottom], own: [own.left, own.top, own.right, own.bottom], ring: [ring.left - 4, ring.top - 4, ring.right + 4, ring.bottom + 4] };
  });
  for (const part of [boxes.own, boxes.ring]) {
    expect(part[0]).toBeGreaterThanOrEqual(boxes.body[0]);
    expect(part[1]).toBeGreaterThanOrEqual(boxes.body[1]);
    expect(part[2]).toBeLessThanOrEqual(boxes.body[2] + 0.5);
    expect(part[3]).toBeLessThanOrEqual(boxes.body[3] + 0.5);
  }
  // Every row's label and every section's name starts where the title does.
  const edges = await panel.evaluate((el) => {
    const left = (node: Element) => {
      const range = document.createRange();
      const text = [...node.childNodes].find((c) => c.nodeType === 3 && c.textContent!.trim()) ?? node;
      range.selectNodeContents(text);
      return range.getBoundingClientRect().left;
    };
    return { title: left(el.querySelector(".panel-title")!), rest: [...el.querySelectorAll(".row-label, .fold-row")].filter((n) => n.getBoundingClientRect().height).map(left) };
  });
  // Under half a pixel apart: rounding would part two that stand on either side of a half.
  expect(edges.rest.length).toBeGreaterThan(0);
  expect(edges.rest.filter((x) => Math.abs(x - edges.title) >= 0.5)).toEqual([]);
  // The long name stays inside its row.
  const font = await row(page, "font").evaluate((el) => ({ row: el.getBoundingClientRect().right, button: el.querySelector("button")!.getBoundingClientRect().right }));
  expect(font.button).toBeLessThanOrEqual(font.row + 0.5);
  // A click at the far end of a section's heading row folds it.
  const fold = panel.getByRole("button", { name: "Text", exact: true });
  await fold.scrollIntoViewIfNeeded();
  const at = (await fold.boundingBox())!;
  const body = (await panel.locator(".panel-body").boundingBox())!;
  expect(at.x + at.width, "the heading row runs to the panel's far side").toBeGreaterThan(body.x + body.width - 30);
  await page.mouse.click(at.x + at.width - 3, at.y + at.height / 2);
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  // The four controls at the top right do not overlap.
  const bar = page.locator(".topbar").first();
  const controls = [bar.locator(".save-status").first(), bar.getByRole("button", { name: "Snapshot", exact: true }), setupButton(page), bar.locator(".export-menu-button")];
  const xs: [number, number][] = [];
  for (const control of controls) {
    const b = (await control.boundingBox())!;
    xs.push([b.x, b.x + b.width]);
  }
  for (let i = 1; i < xs.length; i++) expect(xs[i][0], `control ${i} starts after the one before`).toBeGreaterThanOrEqual(xs[i - 1][1] - 0.5);
});

test("the top bar's icon is muted at rest, in the text colour under the pointer, and the accent while open", async ({ page }) => {
  await start(page, "Panel icon");
  const colour = (name: string) => page.evaluate((v) => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.color = `var(${v})`;
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  }, name);
  const icon = setupButton(page);
  await expect(icon).toHaveCSS("color", await colour("--muted"));
  await icon.hover();
  await expect(icon).toHaveCSS("color", await colour("--text"));
  await icon.click();
  await page.mouse.move(0, 500);
  await expect(icon).toHaveAttribute("aria-pressed", "true");
  await expect(icon).toHaveCSS("color", await colour("--accent"));
  await icon.click();
  await expect(setupPanel(page)).toHaveCount(0);
  await expect(icon).toHaveAttribute("aria-pressed", "false");
});
