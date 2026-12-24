import { test, expect, type Locator, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";
import { setZoom } from "./pages-helpers";

// Card K6: a right-click on selected words gives formats, Comment, Move to Fragments, cut, copy and both pastes.
// The Mac's clipboard is never touched: the page reads a stand-in, and "cut" and "copy" are made events that fill it.
// No test presses a copy, cut or paste key.

type Block = Record<string, unknown>;
const txt = (text: string, mark?: string, attrs?: Record<string, unknown>): Block =>
  ({ type: "text", text, ...(mark ? { marks: [{ type: mark, ...(attrs ? { attrs } : {}) }] } : {}) });
const p = (...content: Block[]): Block => (content.length ? { type: "paragraph", content } : { type: "paragraph" });
const cell = (text: string): Block => ({ type: "tableCell", content: [p(txt(text))] });
const PLAIN: Block[] = [p(txt("Alpha bravo charlie delta echo.")), p(txt("Second line here."))];
const TABLE: Block[] = [{ type: "table", content: [{ type: "tableRow", content: [cell("north south"), cell("east west")] }] }, p()];
const PICTURE = { type: "image", attrs: { assetId: "a".repeat(64), alt: "A picture", width: 300, height: 120 } };

const editorOf = (page: Page, n = 0) => page.getByRole("textbox", { name: /^Writing editor/ }).nth(n);
const ours = (page: Page) => page.getByRole("menu", { name: "Selection actions" });
const tableMenu = (page: Page) => page.getByRole("menu", { name: "Table actions" });
const anyMenu = (page: Page) => page.getByRole("menu");
const row = (page: Page, name: string) => ours(page).getByRole("menuitem", { name, exact: true });
const icon = (page: Page, name: string) => ours(page).getByRole("button", { name, exact: true });
const notice = (page: Page) => page.locator(".notice");
/** The card of the comment being written (C11). */
const draft = (page: Page) => page.locator(".comment-layer article.comment-card"); // in the column, or the one card of a narrow pane

async function standIns(page: Page) {
  await page.addInitScript(() => {
    const win = window as any;
    win.__clip = {};
    win.__refuse = false;
    const real = document.execCommand.bind(document);
    document.execCommand = (name: string, ...rest: [boolean?, string?]) => {
      if (name !== "cut" && name !== "copy") return real(name, ...rest);
      const data = new DataTransfer();
      (document.activeElement ?? document.body).dispatchEvent(new ClipboardEvent(name, { clipboardData: data, bubbles: true, cancelable: true }));
      win.__clip = { html: data.getData("text/html"), text: data.getData("text/plain") };
      return true;
    };
    const no = () => { if (win.__refuse) throw new DOMException("refused", "NotAllowedError"); };
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        readText: async () => { no(); return win.__clip.text ?? ""; },
        read: async () => {
          no();
          const parts: Record<string, string> = {};
          if (win.__clip.html) parts["text/html"] = win.__clip.html;
          if (win.__clip.text) parts["text/plain"] = win.__clip.text;
          return [{ types: Object.keys(parts), getType: async (type: string) => new Blob([parts[type]], { type }) }];
        },
        writeText: async () => {},
        write: async () => {},
      },
    });
    // What the page did with each right-click, read after every handler has had it.
    win.__right = [];
    window.addEventListener("contextmenu", (e) => win.__right.push(e.defaultPrevented), false);
  });
}

/** One project with these blocks in its section, at 1440x900. */
async function open(page: Page, blocks: Block[] = PLAIN, input: Partial<Parameters<typeof seedSections>[1]> = {}) {
  await standIns(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  const ids = await seedSections(page, { count: 1, blocks: () => blocks, ...input });
  await expect(editorOf(page)).toBeVisible();
  return ids;
}

/** Where a stretch of words starts and ends in the document; the nth time they appear. */
const rangeOf = (editor: Locator, words: string, nth = 0) =>
  editor.evaluate((el: any, { words, nth }) => {
    const found: number[] = [];
    el.editor.state.doc.descendants((node: any, pos: number) => {
      if (!node.isText) return;
      for (let at = node.text.indexOf(words); at >= 0; at = node.text.indexOf(words, at + 1)) found.push(pos + at);
    });
    return { from: found[nth], to: found[nth] + words.length };
  }, { words, nth });

async function setSelection(editor: Locator, range: { from: number; to: number }) {
  await editor.evaluate((el: any, range) => el.editor.chain().focus().setTextSelection(range).run(), range);
  // The editor's focus command scrolls a frame later: a point taken before that is stale.
  await editor.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect.poll(() => editor.evaluate((el: any) => String(el.ownerDocument.getSelection()).length)).toBeGreaterThan(0);
}

/** Selects these words with the editor's own command and waits for the page to show them selected. */
async function select(editor: Locator, words: string, nth = 0) {
  const range = await rangeOf(editor, words, nth);
  await setSelection(editor, range);
  return range;
}

/** The point on screen of the character that starts at this position: its middle, or a fraction across it. */
const at = (editor: Locator, pos: number, across = 0.5) =>
  editor.evaluate((el: any, { pos, across }) => {
    const { node, offset } = el.editor.view.domAtPos(pos, 1);
    let text = node;
    let i = offset;
    if (text.nodeType !== 3) {
      text = node.childNodes[offset];
      while (text.nodeType !== 3) text = text.firstChild;
      i = 0;
    }
    const range = document.createRange();
    range.setStart(text, i);
    range.setEnd(text, i + 1);
    const r = range.getBoundingClientRect();
    return { x: r.left + r.width * across, y: r.top + r.height / 2 };
  }, { pos, across });

async function rightClick(page: Page, point: { x: number; y: number }) {
  const size = page.viewportSize()!;
  expect(point.y > 0 && point.y < size.height && point.x > 0 && point.x < size.width, `(${point.x}, ${point.y}) is on screen`).toBe(true);
  await page.mouse.click(point.x, point.y, { button: "right" });
}

/** A right-click in the middle of the character `into` these words. */
async function rightClickWords(page: Page, editor: Locator, words: string, into = 2, nth = 0) {
  const { from } = await rangeOf(editor, words, nth);
  await rightClick(page, await at(editor, from + into));
}

const selected = (editor: Locator) =>
  editor.evaluate((el: any) => {
    const { selection, doc } = el.editor.state;
    return { from: selection.from, to: selection.to, words: doc.textBetween(selection.from, selection.to, "|"), kind: selection.toJSON().type as string };
  });
const content = (editor: Locator) => editor.evaluate((el: any) => JSON.stringify(el.editor.state.doc.toJSON()));
const pageSelection = (page: Page) => page.evaluate(() => String(document.getSelection()));
const cancelled = (page: Page) => page.evaluate(() => (window as any).__right as boolean[]);

/** The four letters nearest the bottom right of what is well on screen: the end of a full line, low down. */
const lowRight = (editor: Locator) => editor.evaluate((el: any) => {
  const { view } = el.editor;
  let best = { pos: 0, left: 0, bottom: 0 };
  view.state.doc.descendants((node: any, pos: number) => {
    if (!node.isText) return;
    for (let i = 3; i < node.text.length; i++) {
      const c = view.coordsAtPos(pos + i, 1);
      if (c.bottom > innerHeight - 60) continue;
      if (c.left + c.bottom > best.left + best.bottom) best = { pos: pos + i, left: c.left, bottom: c.bottom };
    }
  });
  return { from: best.pos - 3, to: best.pos + 1 };
});

/** Waits for fonts and for every movement on the page to end: a point taken before that may move. */
const still = (page: Page) =>
  page.waitForFunction(() => document.fonts.status === "loaded" && document.getAnimations().every((a) => a.playState !== "running"));

async function closeMenu(page: Page) {
  // A menu opened by key shows its first icon's tip, and the first Escape hides only that.
  if (await page.getByRole("tooltip").count()) await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(anyMenu(page)).toHaveCount(0);
}

test("right-click inside selected words: our menu, its rows in order, and the words stay selected", async ({ page }) => {
  await open(page);
  const editor = editorOf(page);
  const range = await select(editor, "bravo charlie");
  const before = await content(editor);
  await rightClickWords(page, editor, "charlie");
  await expect(ours(page)).toBeVisible();
  expect(await cancelled(page)).toEqual([true]);
  for (const name of ["Bold", "Italic", "Underline", "Strikethrough"]) await expect(icon(page, name)).toBeVisible();
  await expect(ours(page).getByRole("menuitem")).toHaveText([
    "Comment on selection⌥⌘M", "Move to Fragments⇧⌘M", "Cut", "Copy", "Paste", "Paste without formatting⇧⌘V",
  ]);
  // The icons row, a rule, two rows, a rule, four rows.
  expect(await ours(page).evaluate((menu) => [...menu.children].map((child) => child.className.includes("menu-rule") ? "-" : child.getAttribute("role"))))
    .toEqual(["group", "-", "menuitem", "menuitem", "-", "menuitem", "menuitem", "menuitem", "menuitem"]);
  expect(await selected(editor)).toMatchObject({ ...range, words: "bravo charlie" });
  await closeMenu(page);
  await expect(editor).toBeFocused();
  expect(await selected(editor)).toMatchObject(range);
  expect(await pageSelection(page)).toBe("bravo charlie");
  expect(await content(editor)).toBe(before);
});

test("on the first and last letter, and with Control held: our menu, the selection the same", async ({ page }) => {
  await open(page);
  const editor = editorOf(page);
  const range = await select(editor, "bravo charlie");
  for (const [pos, across] of [[range.from, 0.2], [range.to - 1, 0.8]] as const) {
    await rightClick(page, await at(editor, pos, across));
    await expect(ours(page)).toBeVisible();
    expect(await selected(editor)).toMatchObject(range);
    await closeMenu(page);
    expect(await selected(editor)).toMatchObject(range);
  }
  const point = await at(editor, range.from + 3);
  await page.keyboard.down("Control");
  await page.mouse.click(point.x, point.y);
  await page.keyboard.up("Control");
  // Only the Mac turns Control with a click into a right-click: elsewhere the test browsers just click.
  if ((await cancelled(page)).length > 2) {
    await expect(ours(page)).toBeVisible();
    expect(await selected(editor)).toMatchObject(range);
  }
});

test("a press outside the selection is left to the Mac: nothing is cancelled and nothing is written", async ({ page }) => {
  await open(page);
  const editor = editorOf(page);
  await select(editor, "bravo");
  const before = await content(editor);
  await rightClickWords(page, editor, "delta");
  await rightClickWords(page, editor, "Second", 2);
  expect(await cancelled(page)).toEqual([false, false]);
  await expect(anyMenu(page)).toHaveCount(0);
  expect(await content(editor)).toBe(before);
});

test("a caret alone keeps the Mac's menu, and Shift+F10 does nothing", async ({ page }) => {
  await open(page);
  const editor = editorOf(page);
  const { from } = await rangeOf(editor, "delta");
  await editor.evaluate((el: any, from) => el.editor.chain().focus().setTextSelection(from).run(), from);
  await page.keyboard.press("Shift+F10");
  await page.keyboard.press("ContextMenu");
  await rightClick(page, await at(editor, from + 2));
  expect((await cancelled(page)).at(-1)).toBe(false);
  await expect(anyMenu(page)).toHaveCount(0);
});

test("several paragraphs, everything, a footnote mark and a link inside the selection", async ({ page }) => {
  await open(page, [
    p(txt("Alpha "), txt("linked words", "link", { href: "https://example.com/x" }), txt(" then"), { type: "footnoteReference", attrs: { id: "note-1" } }, txt(" more words.")),
    p(txt("Second line here.")),
  ]);
  const editor = editorOf(page);
  const from = (await rangeOf(editor, "Alpha")).from;
  const to = (await rangeOf(editor, "Second")).to;
  await setSelection(editor, { from, to });
  const before = await content(editor);
  const mark = (await editor.locator("sup[data-footnote-id]").boundingBox())!;
  const points = [
    await at(editor, (await rangeOf(editor, "linked")).from + 2),
    { x: mark.x + mark.width / 2, y: mark.y + mark.height / 2 },
    await at(editor, (await rangeOf(editor, "Second")).from + 2),
  ];
  for (const point of points) {
    await rightClick(page, point);
    await expect(ours(page)).toBeVisible();
    expect(await selected(editor)).toMatchObject({ from, to, kind: "text" });
    await closeMenu(page);
    expect(await selected(editor)).toMatchObject({ from, to });
  }
  await editor.evaluate((el: any) => el.editor.commands.selectAll());
  await rightClick(page, points[2]);
  await expect(ours(page)).toBeVisible();
  await closeMenu(page);
  expect(await selected(editor)).toMatchObject({ from: 0 });
  expect(await content(editor)).toBe(before);
});

test("a selected picture and a mark selected alone have no words: our menu stays away", async ({ page }) => {
  await open(page, [
    p(txt("Words"), { type: "footnoteReference", attrs: { id: "note-1" } }, txt(" after.")),
    PICTURE,
  ]);
  const editor = editorOf(page);
  const before = await content(editor);
  const mark = await editor.evaluate((el: any) => {
    let found = -1;
    el.editor.state.doc.descendants((node: any, pos: number) => { if (node.type.name === "footnoteReference") found = pos; });
    return found;
  });
  await editor.evaluate((el: any, from) => el.editor.chain().focus().setTextSelection({ from, to: from + 1 }).run(), mark);
  const box = (await editor.locator("sup[data-footnote-id]").boundingBox())!;
  await rightClick(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  await expect(ours(page)).toHaveCount(0);
  const picture = (await editor.locator("figure.doc-image .doc-image-frame").boundingBox())!;
  await rightClick(page, { x: picture.x + picture.width / 2, y: picture.y + picture.height / 2 });
  await expect(ours(page)).toHaveCount(0);
  expect(await content(editor)).toBe(before);
});

test("in a table: words in a cell give our menu, a caret or several cells the table menu", async ({ page }) => {
  await open(page, TABLE);
  const editor = editorOf(page);
  const range = await select(editor, "south");
  await rightClickWords(page, editor, "south");
  await expect(ours(page)).toBeVisible();
  await expect(tableMenu(page)).toHaveCount(0);
  expect(await selected(editor)).toMatchObject(range);
  await closeMenu(page);
  await page.keyboard.press("Shift+F10");
  await expect(ours(page)).toBeVisible();
  await closeMenu(page);
  expect(await selected(editor)).toMatchObject(range);

  const { from } = await rangeOf(editor, "east");
  await editor.evaluate((el: any, from) => el.editor.chain().focus().setTextSelection(from + 1).run(), from);
  await page.keyboard.press("Shift+F10");
  await expect(tableMenu(page)).toBeVisible();
  await expect(ours(page)).toHaveCount(0);
  await closeMenu(page);
  await rightClickWords(page, editor, "east");
  await expect(tableMenu(page)).toBeVisible();
  await closeMenu(page);

  // Several cells, picked as a writer picks them.
  await editor.locator("td").first().click();
  await editor.locator("td").nth(1).click({ modifiers: ["Shift"] });
  await expect.poll(async () => (await selected(editor)).kind).toBe("cell");
  await rightClickWords(page, editor, "south");
  await expect(tableMenu(page)).toBeVisible();
  await expect(ours(page)).toHaveCount(0);
  await expect(tableMenu(page).getByRole("menuitem", { name: "Merge cells" })).toBeEnabled();
  await closeMenu(page);
  expect((await selected(editor)).kind).toBe("cell");
});

test("Bold from the icons row keeps the selection and shows as pressed, in the accent", async ({ page }) => {
  await open(page);
  const editor = editorOf(page);
  const range = await select(editor, "bravo");
  await rightClickWords(page, editor, "bravo");
  await expect(icon(page, "Bold")).toHaveAttribute("aria-pressed", "false");
  await icon(page, "Bold").click();
  await expect(anyMenu(page)).toHaveCount(0);
  await expect(editor.locator("strong")).toHaveText("bravo");
  await expect(editor).toBeFocused();
  expect(await selected(editor)).toMatchObject(range);
  await rightClickWords(page, editor, "bravo");
  await expect(icon(page, "Bold")).toHaveAttribute("aria-pressed", "true");
  await expect(icon(page, "Italic")).toHaveAttribute("aria-pressed", "false");
  const accent = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.color = "var(--accent)";
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
  await expect(icon(page, "Bold")).toHaveCSS("color", accent);
  await icon(page, "Italic").hover();
  await expect(page.getByRole("tooltip")).toHaveText("Italic");
  for (const [name, tag] of [["Italic", "em"], ["Underline", "u"], ["Strikethrough", "s"]] as const) {
    if (!(await ours(page).count())) await rightClickWords(page, editor, "bravo");
    await icon(page, name).click();
    await expect(editor.locator(tag)).toHaveText("bravo");
  }
});

test("Cut, Copy and both pastes", async ({ page }) => {
  await open(page, [p(txt("Alpha "), txt("bravo", "bold"), txt(" charlie delta.")), p()]);
  const editor = editorOf(page);
  const clip = () => page.evaluate(() => (window as any).__clip as { html: string; text: string });
  const text = () => editor.evaluate((el: any) => el.editor.getText({ blockSeparator: "|" }) as string);

  await select(editor, "bravo");
  await rightClickWords(page, editor, "bravo");
  await row(page, "Copy").click();
  await expect.poll(async () => (await clip()).text).toBe("bravo");
  expect((await clip()).html).toContain("<strong>");
  expect(await text()).toBe("Alpha bravo charlie delta.|");

  await select(editor, "charlie");
  await rightClickWords(page, editor, "charlie");
  await row(page, "Paste").click();
  await expect.poll(text).toBe("Alpha bravo bravo delta.|");
  await expect(editor.locator("strong")).toHaveCount(2);
  await page.keyboard.press("Meta+z");
  await expect.poll(text).toBe("Alpha bravo charlie delta.|");

  await select(editor, "delta");
  await rightClickWords(page, editor, "delta");
  await row(page, "Paste without formatting").click();
  await expect.poll(text).toBe("Alpha bravo charlie bravo.|");
  await expect(editor.locator("strong")).toHaveCount(1);
  await page.keyboard.press("Meta+z");

  await select(editor, " charlie");
  await rightClickWords(page, editor, "charlie");
  await row(page, "Cut").click();
  await expect.poll(text).toBe("Alpha bravo delta.|");
  expect((await clip()).text).toBe(" charlie");
  await expect(editor).toBeFocused();
  await page.keyboard.press("Meta+z");
  await expect.poll(text).toBe("Alpha bravo charlie delta.|");
});

test("a browser that refuses: the words stay and a notice says why, for each paste", async ({ page }) => {
  await open(page);
  const editor = editorOf(page);
  const before = await content(editor);
  await page.evaluate(() => { (window as any).__refuse = true; });
  await select(editor, "bravo");
  await rightClickWords(page, editor, "bravo");
  await row(page, "Paste").click();
  await expect(notice(page)).toContainText("Press ⌘V to paste with its look.");
  expect(await content(editor)).toBe(before);
  await select(editor, "bravo");
  await rightClickWords(page, editor, "bravo");
  await row(page, "Paste without formatting").click();
  await expect(notice(page)).toContainText("The browser did not allow paste from the menu. Press ⇧⌘V to paste without formatting.");
  expect(await content(editor)).toBe(before);
});

test("by key: the first icon has the focus and its tip, the first Escape hides the tip, the second the menu", async ({ page }) => {
  await open(page);
  const editor = editorOf(page);
  const range = await select(editor, "bravo");
  for (const key of ["Shift+F10", "ContextMenu"]) {
    await page.keyboard.press(key);
    await expect(icon(page, "Bold")).toBeFocused();
    await expect(page.getByRole("tooltip")).toHaveText("Bold");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await expect(ours(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(anyMenu(page)).toHaveCount(0);
    await expect(editor).toBeFocused();
    expect(await selected(editor)).toMatchObject(range);
    expect(await pageSelection(page)).toBe("bravo");
  }
  await page.keyboard.press("Shift+F10");
  await page.keyboard.press("ArrowRight");
  await expect(icon(page, "Italic")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(editor.locator("em")).toHaveText("bravo");
});

test("by key: Down to Comment, Enter, and the letters are in the draft, not the writing", async ({ page }) => {
  await open(page);
  const editor = editorOf(page);
  await select(editor, "bravo");
  const before = await content(editor);
  await page.keyboard.press("Shift+F10");
  await expect(icon(page, "Bold")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(row(page, "Comment on selection")).toHaveAttribute("data-highlighted", "");
  await page.keyboard.press("Enter");
  await expect(draft(page).getByRole("textbox")).toBeFocused();
  await page.keyboard.type("a note");
  await expect(draft(page).getByRole("textbox")).toHaveValue("a note");
  expect(await content(editor)).toBe(before);
});

test("by key with the pointer resting where the menu opens: the keys choose, not the pointer", async ({ page }) => {
  await open(page);
  const editor = editorOf(page);
  await select(editor, "bravo");
  await page.keyboard.press("Shift+F10");
  const cut = (await row(page, "Cut").boundingBox())!;
  await closeMenu(page);
  await page.mouse.move(cut.x + 40, cut.y + 10);
  await page.keyboard.press("Shift+F10");
  await expect(icon(page, "Bold")).toBeFocused();
  await still(page);
  await page.waitForTimeout(200); // the engines tell of the row under a resting pointer a moment later
  await page.keyboard.press("ArrowDown");
  await expect(row(page, "Comment on selection")).toHaveAttribute("data-highlighted", "");
  await page.mouse.move(cut.x + 44, cut.y + 12);
  await expect(row(page, "Cut")).toHaveAttribute("data-highlighted", "");
});

test("typing with the menu open changes nothing", async ({ page }) => {
  await open(page);
  const editor = editorOf(page);
  const range = await select(editor, "bravo charlie");
  const before = await content(editor);
  const keys = ["q", "Shift+Q", "Backspace", "Delete", "Alt+Backspace", "Meta+Backspace", "Control+h", "Control+d", "Control+o"];
  const type = async () => {
    for (const key of keys) await page.keyboard.press(key);
    await expect(ours(page)).toBeVisible();
    expect(await content(editor)).toBe(before);
    expect(await selected(editor)).toMatchObject(range);
  };
  await rightClickWords(page, editor, "charlie");
  await expect(ours(page)).toBeVisible();
  await type();
  await closeMenu(page);
  await page.keyboard.press("Shift+F10");
  await expect(icon(page, "Bold")).toBeFocused();
  await type();
  await page.keyboard.press("ArrowDown");
  await type();
});

test("Shift let go inside the menu: Paste still brings the bold", async ({ page }) => {
  await open(page, [p(txt("Alpha "), txt("bravo", "bold"), txt(" charlie."))]);
  const editor = editorOf(page);
  await select(editor, "bravo");
  await rightClickWords(page, editor, "bravo");
  await row(page, "Copy").click();
  await select(editor, "charlie");
  await page.mouse.move(2, 2); // Chromium highlights the row a menu appears under
  await page.keyboard.down("Shift");
  await page.keyboard.press("F10");
  await expect(icon(page, "Bold")).toBeFocused();
  await page.keyboard.up("Shift");
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowDown");
  await expect(row(page, "Paste")).toHaveAttribute("data-highlighted", "");
  await page.keyboard.press("Enter");
  await expect(editor.locator("strong")).toHaveText(["bravo", "bravo"]);
});

test("in a fragment open in the writer Move to Fragments is off; the Fragments panel keeps the Mac's menu", async ({ page }) => {
  await open(page, PLAIN, { fragments: 1 });
  await page.locator(".group-title").filter({ hasText: /^Fragments$/ }).click();
  await page.locator(".fragment-library .fragment-item .fragment-title").first().click();
  const panel = page.locator(".fragment-library .fragment-text");
  await expect(panel).toBeVisible();
  await panel.click({ clickCount: 3 });
  await panel.click({ button: "right" });
  expect(await cancelled(page)).toEqual([false]);
  await expect(anyMenu(page)).toHaveCount(0);

  await page.getByRole("button", { name: "Open in editor" }).click();
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await expect(editor).toContainText("Fragment 1 text.");
  await select(editor, "Fragment");
  await rightClickWords(page, editor, "Fragment");
  await expect(row(page, "Move to Fragments")).toHaveAttribute("aria-disabled", "true");
  await expect(row(page, "Comment on selection")).not.toHaveAttribute("aria-disabled", "true");
});

test("Move to Fragments from the menu takes the words out of the section", async ({ page }) => {
  await open(page);
  const editor = editorOf(page);
  await select(editor, "bravo ");
  await rightClickWords(page, editor, "bravo");
  await row(page, "Move to Fragments").click();
  await expect(editor.locator(":scope > p").first()).toHaveText("Alpha charlie delta echo.");
  await expect(editor).toBeFocused();
});

test("a picture inside the selection: a right-click on it keeps the words selected and gives our menu", async ({ page }) => {
  await open(page, [p(txt("Alpha bravo")), PICTURE, p(txt("charlie delta"))]);
  const editor = editorOf(page);
  const range = { from: (await rangeOf(editor, "bravo")).from, to: (await rangeOf(editor, "charlie")).to };
  await setSelection(editor, range);
  const before = await content(editor);
  const picture = (await editor.locator("figure.doc-image .doc-image-frame").boundingBox())!;
  await rightClick(page, { x: picture.x + picture.width / 2, y: picture.y + picture.height / 2 });
  await expect(ours(page)).toBeVisible();
  expect(await selected(editor)).toMatchObject(range);
  expect(await content(editor)).toBe(before);
});

test("in a split the pane that was right-clicked acts", async ({ page }) => {
  await open(page, PLAIN, { count: 2 });
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 2/ }).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  const left = page.locator('.split-pane[data-side="left"] .writing-surface');
  const right = page.locator('.split-pane[data-side="right"] .writing-surface');
  await select(left, "bravo");
  await rightClickWords(page, left, "bravo");
  await expect(ours(page)).toBeVisible();
  await icon(page, "Bold").click();
  await expect(left.locator("strong")).toHaveText("bravo");
  await expect(right.locator("strong")).toHaveCount(0);
  await select(right, "charlie");
  // The words the left pane still holds are not shown as selected any more: the Mac's menu there.
  await rightClickWords(page, left, "bravo");
  expect((await cancelled(page)).at(-1)).toBe(false);
  await expect(ours(page)).toHaveCount(0);
  await select(right, "charlie");
  await rightClickWords(page, right, "charlie");
  await row(page, "Comment on selection").click();
  await expect(draft(page)).toHaveAccessibleName(/charlie/);
});

test("in Scroll through sections the section that was right-clicked acts", async ({ page }) => {
  await open(page, PLAIN, { count: 3, scroll: true });
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  const first = editorOf(page, 0);
  const second = editorOf(page, 1);
  await select(second, "charlie");
  await select(first, "delta");
  // The words the second section still holds are not shown as selected while the first has the caret.
  await second.locator(":scope > p").first().scrollIntoViewIfNeeded();
  await rightClickWords(page, second, "charlie");
  expect((await cancelled(page)).at(-1)).toBe(false);
  await expect(ours(page)).toHaveCount(0);
  await select(second, "charlie");
  await rightClickWords(page, second, "charlie");
  await expect(ours(page)).toBeVisible();
  await icon(page, "Bold").click();
  await expect(second.locator("strong")).toHaveText("charlie");
  await expect(first.locator("strong")).toHaveCount(0);
  await rightClickWords(page, second, "charlie");
  await row(page, "Move to Fragments").click();
  await expect(second.locator(":scope > p").first()).toHaveText("Alpha bravo  delta echo.");
  await expect(first.locator(":scope > p").first()).toHaveText("Alpha bravo charlie delta echo.");
});

test("a menu closed without a choice gives the keyboard back to the words", async ({ page }) => {
  await open(page);
  const editor = editorOf(page);
  const range = await select(editor, "bravo charlie");
  await rightClickWords(page, editor, "bravo", 1);
  await rightClickWords(page, editor, "bravo", 0);
  await expect(ours(page)).toBeVisible();
  await page.setViewportSize({ width: 1400, height: 880 });
  await expect(anyMenu(page)).toHaveCount(0);
  await expect(editor).toBeFocused();
  expect(await selected(editor)).toMatchObject(range);
  await rightClickWords(page, editor, "bravo", 1);
  await page.locator(".sidebar input").first().click();
  await expect(anyMenu(page)).toHaveCount(0);
  await expect(page.locator(".sidebar input").first()).toBeFocused();
});

// WebKit has given places inside a zoomed page in two ways: as drawn (the test browsers), or in the page's own pixels.
for (const own of [false, true])
  test(`at 150%, places ${own ? "in the page's own pixels" : "as drawn"}: a right-click and Shift+F10 open the menu at the words`, async ({ page }) => {
    if (own) await page.addInitScript(() => {
      const zoomOf = (node: Node) => {
        let zoom = 1;
        for (let el = node instanceof Element ? node : node.parentElement; el; el = el.parentElement) zoom *= parseFloat(getComputedStyle(el).zoom) || 1;
        return zoom;
      };
      for (const proto of [Element.prototype, Range.prototype]) {
        const { getBoundingClientRect: one, getClientRects: all } = proto;
        const own = (at: Element | Range, r: DOMRect) => {
          const zoom = zoomOf(at instanceof Range ? at.startContainer : at);
          return new DOMRect(r.x / zoom, r.y / zoom, r.width / zoom, r.height / zoom);
        };
        proto.getBoundingClientRect = function (this: Element | Range) { return own(this, one.call(this)); };
        proto.getClientRects = function (this: Element | Range) { return [...all.call(this)].map((r) => own(this, r)) as unknown as DOMRectList; };
      }
    });
    await open(page, [...Array.from({ length: 12 }, (_, i) => p(txt(`Paragraph ${i}.`))), ...PLAIN]);
    await page.setViewportSize({ width: 2560, height: 1440 });
    await setZoom(page, 150);
    const editor = editorOf(page);
    const range = await select(editor, "bravo charlie");
    const scale = own ? 1.5 : 1;
    const inside = await at(editor, range.from + 2);
    await rightClick(page, { x: inside.x * scale, y: inside.y * scale });
    await expect(ours(page)).toBeVisible();
    await closeMenu(page);
    await page.keyboard.press("Shift+F10");
    const box = (await ours(page).boundingBox())!;
    const last = await at(editor, range.to - 1, 1);
    expect(Math.abs(box.x - last.x * scale)).toBeLessThan(2);
    expect(box.y - last.y * scale).toBeGreaterThan(0);
    expect(box.y - last.y * scale).toBeLessThan(30);
    expect(await selected(editor)).toMatchObject(range);
  });

test("near the window's bottom right corner the menu opens up and to the left, inside the window", async ({ page }) => {
  await open(page, Array.from({ length: 30 }, (_, i) => p(txt(`Paragraph ${i} of many, long enough that its end is near the right edge of the paper.`))));
  await page.setViewportSize({ width: 850, height: 600 });
  const editor = editorOf(page);
  await still(page);
  const range = await lowRight(editor);
  await setSelection(editor, range);
  const point = await at(editor, range.to - 1);
  await rightClick(page, point);
  await expect(ours(page)).toBeVisible();
  // The press was nearer the right edge than the menu is wide, and too low for it to open downwards.
  const size = (await ours(page).boundingBox())!;
  expect(point.x + size.width, "no room to the right").toBeGreaterThan(850);
  expect(point.y + size.height, "no room below").toBeGreaterThan(600);
  await expect.poll(async () => {
    const box = (await ours(page).boundingBox())!;
    const inside = box.x >= 0 && box.y >= 0 && box.x + box.width <= 850 && box.y + box.height <= 600;
    return { inside, above: box.y + box.height <= point.y + 1, left: box.x + box.width <= point.x + 1, box, point };
  }).toMatchObject({ inside: true, above: true, left: true });
});

// Pictures of the menu for the card, taken only when a folder for them is named.
const PICTURES = process.env.K6_PICTURES;
for (const [width, height] of [[1440, 900], [2560, 1440]] as const)
  for (const colorScheme of ["light", "dark"] as const)
    test(`pictures ${width}x${height} ${colorScheme}`, async ({ page, browserName }) => {
      test.skip(!PICTURES, "only when pictures are asked for");
      const line = "Alpha bravo charlie delta echo, and a longer run of words to reach toward the right edge of the paper.";
      await open(page, [p(txt("Alpha "), txt("bravo", "bold"), txt(" charlie delta echo.")), ...Array.from({ length: 80 }, () => p(txt(line)))], { count: 2 });
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme });
      const editor = editorOf(page);
      const shot = async (name: string, whole = false) => {
        await still(page);
        const box = (await ours(page).boundingBox())!;
        const clip = whole ? undefined : { x: box.x - 260, y: box.y - 90, width: box.width + 420, height: box.height + 130 };
        await page.screenshot({ path: `${PICTURES}/${browserName}-${width}x${height}-${colorScheme}-${name}.png`, clip });
      };
      for (const [name, words] of [["rest", "charlie"], ["bold", "bravo"], ["hover", "charlie"]] as const) {
        await select(editor, words);
        await rightClickWords(page, editor, words);
        await page.mouse.move(2, height - 2);
        if (name === "hover") await row(page, "Move to Fragments").hover();
        await shot(name);
        await closeMenu(page);
      }
      const nth = await editor.evaluate((el) => [...el.querySelectorAll(":scope > p")].map((q) => q.getBoundingClientRect().bottom < innerHeight - 4).lastIndexOf(true));
      const range = await rangeOf(editor, "paper", nth - 1);
      await setSelection(editor, range);
      await rightClick(page, await at(editor, range.from + 2));
      await page.mouse.move(2, height - 2);
      await shot("corner", true);
      await closeMenu(page);
      // Within a menu's width of the window's right edge: the right pane of a split, at 150%.
      await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 2/ }).click({ modifiers: ["ControlOrMeta"] });
      const right = page.locator('.split-pane[data-side="right"] .writing-surface');
      await right.click();
      await page.keyboard.press("Meta+=");
      await page.keyboard.press("Meta+=");
      await still(page);
      const low = await lowRight(right);
      await setSelection(right, low);
      const point = await at(right, low.to - 1);
      await rightClick(page, point);
      await page.mouse.move(2, height - 2);
      expect((await ours(page).boundingBox())!.x + (await ours(page).boundingBox())!.width, "the menu opened to the left").toBeLessThanOrEqual(point.x + 1);
      await shot("edge", true);
      await closeMenu(page);
      await page.keyboard.press("Shift+F10");
      await expect(page.getByRole("tooltip")).toHaveText("Bold");
      await shot("key");
    });
