import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "../tests/pages-helpers";
import { png } from "../tests/helpers/png";

// T2: writing by touch on an iPad. No engine here has an on-screen keyboard: `keyboard` fakes the one thing an iPad tells
// the page about it, a visual viewport that is less high. Set PW_BROWSER=webkit for the same cases in WebKit.

const size = { width: 1180, height: 820 };
test.use({ hasTouch: true, viewport: size, screen: size, actionTimeout: 5000 });
/** An iPad's keyboard lying down, with its row of words. */
const KEYS = 400;

const editor = (page: Page) => page.getByRole("textbox", { name: /^Writing editor/ }).first();
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const line = (text: string) => ({ type: "paragraph", content: text ? [{ type: "text", text }] : undefined });

/** The keyboard covers `px`; `page`: how far Safari has pushed the page up. */
const keyboard = (page: Page, px: number, more: { scale?: number; offsetTop?: number } = {}) => page.evaluate(([px, more]) => {
  const view = window.visualViewport!;
  const { scale = 1, offsetTop = 0 } = more as { scale?: number; offsetTop?: number };
  const set = (name: string, get: () => number) => Object.defineProperty(view, name, { configurable: true, get });
  set("height", () => (document.documentElement.clientHeight - (px as number)) / scale);
  set("scale", () => scale);
  set("offsetTop", () => offsetTop);
  view.dispatchEvent(new Event("resize"));
}, [px, more] as const);

async function write(page: Page, blocks: object[], caret: number | "end" = "end") {
  await create(page, "Tides");
  await editor(page).evaluate((el: any, [blocks, caret]) => {
    el.editor.commands.setContent({ type: "doc", content: blocks }, { emitUpdate: true });
    el.editor.commands.focus(caret);
  }, [blocks, caret] as const);
  await expect(page.locator(".save-status")).toHaveText("Saved");
}

const select = (page: Page, words: string) => editor(page).evaluate((el: any, words) => {
  let at = -1;
  el.editor.state.doc.descendants((node: any, pos: number) => { if (node.isText && at < 0 && node.text.includes(words)) at = pos + node.text.indexOf(words); });
  el.editor.chain().focus().setTextSelection({ from: at, to: at + words.length }).run();
}, words);
const selected = (page: Page) => editor(page).evaluate((el: any) => {
  const { doc, selection } = el.editor.state;
  return doc.textBetween(selection.from, selection.to, "|");
});
const json = (page: Page) => editor(page).evaluate((el: any) => JSON.stringify(el.editor.getJSON()));

/** The caret's bottom in the window. WebKit gives a zoomed page's own px. */
const caretBottom = (page: Page) => editor(page).evaluate((el: any) => {
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;visibility:hidden;width:100px;height:1px;zoom:0.5";
  document.body.append(probe);
  const unzoomed = probe.getBoundingClientRect().width > 75;
  probe.remove();
  let zoom = 1;
  for (let n = el; n; n = n.parentElement) zoom *= parseFloat(getComputedStyle(n).zoom) || 1;
  return el.editor.view.coordsAtPos(el.editor.state.selection.head).bottom * (unzoomed ? zoom : 1);
});
const box = async (at: Locator) => {
  const r = await at.evaluate((el) => { const { top, bottom } = el.getBoundingClientRect(); return { top, bottom }; });
  return r;
};
const inSight = (at: Locator) => expect.poll(async () => { const b = await box(at); return b.top >= 0 && b.bottom <= size.height - KEYS + 1; }).toBe(true);
const settled = (page: Page) => page.evaluate(() => new Promise<void>((done) => { let n = 40; const f = () => (--n ? requestAnimationFrame(f) : done()); f(); }));

const LONG = Array.from({ length: 24 }, (_, i) => line(`Line ${i + 1} of the text.`));

test.describe("the on-screen keyboard", () => {
  test("the line being typed, the toolbar and the footer stay above it, and all is as it was once it goes", async ({ page }) => {
    await write(page, LONG);
    await editor(page).evaluate((el: any) => el.closest(".writer-scroll").scrollTo(0, 60));
    // The caret on a line the keyboard will cover.
    await editor(page).evaluate((el: any) => {
      const view = el.editor.view;
      let pos = 1;
      el.editor.state.doc.descendants((n: any, p: number) => { if (n.isTextblock && document.elementFromPoint(600, 700) && view.nodeDOM(p).getBoundingClientRect().top < 680) pos = p + 1; });
      el.editor.commands.setTextSelection(pos);
    });
    await settled(page);
    const before = await caretBottom(page);
    expect(before).toBeGreaterThan(size.height - KEYS);
    const paper = () => page.locator(".editor-paper").first().evaluate((el) => [getComputedStyle(el).zoom, (el as HTMLElement).offsetWidth].join());
    const [zoom, writes] = [await paper(), await json(page)];
    const toolbar = await box(page.locator(".format-bar"));

    await keyboard(page, KEYS);
    await expect.poll(() => caretBottom(page)).toBeLessThanOrEqual(size.height - KEYS);
    await settled(page);
    expect(await caretBottom(page)).toBeLessThanOrEqual(size.height - KEYS);
    expect(await box(page.locator(".format-bar"))).toEqual(toolbar);
    await inSight(page.locator(".pane-footer"));
    expect(await paper()).toBe(zoom);
    await expect(page.locator(".save-status")).toHaveText("Saved");

    // Typing on, line after line, stays in sight.
    for (let i = 0; i < 6; i++) { await page.keyboard.press("Enter"); await page.keyboard.type("more"); }
    expect(await caretBottom(page)).toBeLessThanOrEqual(size.height - KEYS);
    for (let i = 0; i < 6; i++) await page.keyboard.press("ControlOrMeta+z");

    await settled(page);
    const line = await caretBottom(page);
    await keyboard(page, 0);
    await settled(page);
    expect(Math.abs(await caretBottom(page) - line)).toBeLessThan(2);
    expect((await box(page.locator(".app-shell"))).bottom).toBe(size.height);
    expect(writes).toContain("Line 24");
  });

  test("the strip of a hardware keyboard, a floating keyboard and a pinch change nothing", async ({ page }) => {
    await write(page, LONG);
    const shell = () => page.locator(".app-shell").evaluate((el) => el.getBoundingClientRect().height);
    await page.evaluate(() => { const real = window.scrollTo; (window as any).scrolls = 0; window.scrollTo = ((...a: any[]) => { (window as any).scrolls++; (real as any)(...a); }) as any; });
    for (const [px, more] of [[55, {}], [0, {}], [0, { scale: 2, offsetTop: 150 }]] as const) {
      await keyboard(page, px, more);
      expect(await shell()).toBe(size.height);
    }
    expect(await page.evaluate(() => (window as any).scrolls)).toBe(0);
    // With the keyboard up a pinch still counts what is covered in the page's own px.
    await keyboard(page, KEYS, { scale: 2 });
    expect(await shell()).toBe(size.height - KEYS);
  });

  test("the page that Safari has pushed up comes back, so that the toolbar is on screen", async ({ page }) => {
    await write(page, LONG);
    await page.evaluate(() => { (window as any).to = []; window.scrollTo = ((x: number, y: number) => (window as any).to.push([x, y])) as any; });
    await keyboard(page, KEYS, { offsetTop: 180 });
    expect(await page.evaluate(() => (window as any).to)).toEqual([[0, 0]]);
  });

  test("a footnote, a comment and Find stay above it", async ({ page }) => {
    await write(page, LONG, 1);
    // The foot of the page on screen, where the footnotes are.
    await page.locator('.group-title', { hasText: /^Research$/ }).tap();
    await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).tap();
    await button(page, "Insert footnote at cursor").tap();
    const note = page.getByLabel("Footnote 1 text");
    await expect(note).toBeFocused();
    await keyboard(page, KEYS);
    await inSight(note);
    await settled(page);
    await inSight(note);
    await page.keyboard.type("a note");
    await expect(note).toHaveValue("a note");
    await keyboard(page, 0);
    await button(page, "Close research").tap();

    await select(page, "Line 9");
    await button(page, "Comment on selection").tap();
    const card = page.locator(".comment-layer").getByRole("textbox", { name: "Comment", exact: true });
    await expect(card).toBeFocused();
    await keyboard(page, KEYS);
    await inSight(page.locator(".comment-layer").getByRole("button", { name: "Save", exact: true }));
    await settled(page);
    await inSight(page.locator(".comment-layer").getByRole("button", { name: "Save", exact: true }));
    await page.locator(".comment-layer").getByRole("button", { name: "Cancel", exact: true }).tap();

    await button(page, "Command palette").tap();
    await page.getByRole("combobox", { name: "Search commands" }).fill("Find");
    await page.getByRole("option", { name: /^Find/ }).first().tap();
    await expect(page.getByRole("textbox", { name: "Find", exact: true })).toBeFocused();
    await inSight(page.locator(".find-bar"));
  });

  test("a dialog with a box to type in, and an open panel, stand above it", async ({ page }) => {
    await write(page, LONG);
    await page.locator(".breadcrumb-title").tap();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await keyboard(page, KEYS);
    await inSight(dialog.getByRole("button", { name: "Save", exact: true }));
    await inSight(dialog.getByRole("textbox").first());
    await keyboard(page, 0);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).tap();

    await page.locator(".sidebar-bottom-groups").getByRole("button", { name: "Settings", exact: true }).tap();
    const settings = page.getByRole("dialog").first();
    await expect(settings).toBeVisible();
    await keyboard(page, KEYS);
    await inSight(settings);
  });
});

test("only the engine of an iPad is told not to enlarge the page for a small box", async ({ page }) => {
  await page.goto("/");
  const words = () => page.locator('meta[name="viewport"]').getAttribute("content");
  expect(await words()).not.toContain("maximum-scale");
  await page.addInitScript(() => { const real = CSS.supports.bind(CSS); CSS.supports = ((...a: [any, any]) => a[0] === "-webkit-touch-callout" || real(...a)) as any; });
  await page.reload();
  await expect.poll(words).toBe("width=device-width, initial-scale=1, maximum-scale=1");
});

test.describe("selected words", () => {
  test("a tap on the toolbar leaves the words selected and the keyboard in the text", async ({ page }) => {
    await write(page, [line("one two three")]);
    await select(page, "two");
    await editor(page).evaluate((el) => { (window as any).left = 0; el.addEventListener("blur", () => (window as any).left++); });
    for (const name of [/^Bold/, /^Italic/, /^Underline/]) {
      await button(page, name).first().tap();
      expect(await selected(page)).toBe("two");
    }
    expect(await page.evaluate(() => [(window as any).left, String(getSelection())])).toEqual([0, "two"]);
    expect(await json(page)).toContain('{"type":"text","marks":[{"type":"bold"},{"type":"italic"},{"type":"underline"}],"text":"two"}');
  });

  test("highlight, comment and Move to Fragments act on them", async ({ page }) => {
    await write(page, [line("one two three four")]);
    await select(page, "two");
    if (!await button(page, "Text colour and highlight").count()) await button(page, "More formatting").tap();
    await button(page, "Text colour and highlight").tap();
    await page.getByRole("button", { name: /^Highlight.*yellow/i }).tap();
    expect(await selected(page)).toBe("two");
    expect(await json(page)).toMatch(/"highlight":"yellow"[^}]*}}],"text":"two"/);
    await page.keyboard.press("Escape");
    await select(page, "three");
    await button(page, "Comment on selection").tap();
    await page.keyboard.type("why");
    await page.locator(".comment-layer").getByRole("button", { name: "Save", exact: true }).tap();
    await expect(page.locator(".comment-hl")).toHaveText("three");
    await select(page, "four");
    await button(page, "Move to Fragments").tap();
    await expect.poll(() => json(page)).not.toContain("four");
    await expect(page.getByText("four").first()).toBeVisible();
  });
});

/** The page's own selection from `a` to `b`, as the handles on an iPad move it. */
const handles = (page: Page, a: string, b: string) => editor(page).evaluate((el, [a, b]) => {
  const node = (words: string) => {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) if (walk.currentNode.textContent === words) return walk.currentNode;
    throw new Error(words);
  };
  getSelection()!.setBaseAndExtent(node(a), 0, node(b), b.length);
}, [a, b]);
const cell = (text: string) => ({ type: "tableCell", content: [line(text)] });
const table = { type: "table", content: [["a1", "b1", "c1"], ["a2", "b2", "c2"]].map((row) => ({ type: "tableRow", content: row.map(cell) })) };

test("cells are picked with the selection's handles, merged and split from the toolbar, and no word is lost", async ({ page }) => {
  await write(page, [line("before"), table, line("after")]);
  const picked = page.locator(".selectedCell");
  const cellOf = (text: string) => editor(page).locator("td", { hasText: text });
  await cellOf("a1").tap();
  await handles(page, "a1", "b1");
  await expect(picked).toHaveText(["a1", "b1"]);
  // On from there: the page's selection is the last cell's now.
  await handles(page, "b1", "b2");
  await expect(picked).toHaveText(["a1", "b1", "a2", "b2"]);

  if (!await button(page, "Table controls").count()) await button(page, "More formatting").tap();
  await button(page, "Table controls").tap();
  await expect(button(page, "Split cell")).toBeDisabled();
  await button(page, "Merge cells").tap();
  await expect(editor(page).locator("td")).toHaveText(["a1b1a2b2", "c1", "c2"]);
  await button(page, "Split cell").tap();
  await expect(editor(page).locator("td")).toHaveCount(6);
  for (const words of ["before", "a1", "b1", "c1", "a2", "b2", "c2", "after"]) await expect(editor(page)).toContainText(words);

  // A tap ends the pick, words in one cell are words, and a selection that leaves the table is one too.
  await button(page, "Table controls").tap();
  await expect(button(page, "Split cell")).toHaveCount(0);
  await cellOf("c1").tap();
  await expect(picked).toHaveCount(0);
  await handles(page, "c1", "c1");
  expect(await selected(page)).toBe("c1");
  await handles(page, "before", "after");
  await expect(picked).toHaveCount(0);
});

/** A finger pressed, moved and lifted. Chromium's are the engine's own touches; WebKit gets the page's events only. */
async function swipe(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  const at = (n: number) => ({ x: from.x + ((to.x - from.x) * n) / 8, y: from.y + ((to.y - from.y) * n) / 8 });
  if (page.context().browser()!.browserType().name() === "chromium") {
    const client = await page.context().newCDPSession(page);
    await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
    for (let n = 1; n <= 8; n++) await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [at(n)] });
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    return;
  }
  await page.evaluate(([from, ...moves]) => {
    const target = document.elementFromPoint(from.x, from.y)!;
    const send = (type: string, { x, y }: { x: number; y: number }) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      const finger = { identifier: 1, target, clientX: x, clientY: y };
      Object.assign(event, { touches: type === "touchend" ? [] : [finger], changedTouches: [finger] });
      target.dispatchEvent(event);
    };
    send("touchstart", from);
    for (const at of moves) send("touchmove", at);
    send("touchend", moves.at(-1)!);
  }, [from, ...Array.from({ length: 8 }, (_, n) => at(n + 1))]);
}

test("a column's edge is pulled by a finger; a scroll that begins there is a scroll", async ({ page }) => {
  await write(page, [line("before"), table, ...LONG]);
  const first = editor(page).locator("td").first();
  await first.scrollIntoViewIfNeeded();
  const widths = () => editor(page).evaluate((el: any) => {
    const out: unknown[] = [];
    el.editor.state.doc.descendants((n: any) => { if (n.type.name === "tableCell") out.push(n.attrs.colwidth?.[0] ?? null); });
    return out;
  });
  const b = (await first.boundingBox())!;
  const edge = { x: b.x + b.width - 6, y: b.y + b.height / 2 };
  await swipe(page, edge, { x: edge.x + 8, y: edge.y + 60 });
  expect(await widths()).toEqual([null, null, null, null, null, null]);
  const b2 = (await first.boundingBox())!;
  await swipe(page, { x: b2.x + b2.width - 6, y: b2.y + b2.height / 2 }, { x: b2.x + b2.width - 86, y: b2.y + b2.height / 2 });
  const [a1, b1, , a2] = (await widths()) as (number | null)[];
  expect(a1).toBeGreaterThan(39);
  expect(a2).toBe(a1);
  expect(b1).toBeNull();
  expect((await first.boundingBox())!.width).toBeLessThan(b2.width - 40);
  expect(await editor(page).evaluate((el: any) => el.editor.getText())).toContain("a1");
});

test("a picture: a tap selects it, its caption is typed in place, and its alt text is in the palette", async ({ page }) => {
  await write(page, [line("Before the picture.")]);
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    (async () => {
      if (!await button(page, "Insert").count()) await button(page, "More formatting").tap();
      await button(page, "Insert").tap();
      await page.getByRole("menuitem", { name: "Insert image" }).tap();
    })(),
  ]);
  await chooser.setFiles({ name: "figure.png", mimeType: "image/png", buffer: png(400, 200, () => [70, 110, 160]) });
  await page.getByLabel("Image alternative text").getByRole("textbox").fill("Blue");
  await page.getByLabel("Image alternative text").getByRole("button", { name: "Insert", exact: true }).tap();
  const figure = editor(page).locator("figure.doc-image");
  await expect(figure.locator("img")).toBeVisible();
  await editor(page).locator("p").first().tap();
  await figure.locator("img").tap();
  await expect(figure).toHaveClass(/ProseMirror-selectednode/);
  await figure.getByRole("textbox", { name: "Image caption" }).tap();
  await keyboard(page, KEYS);
  await inSight(figure.getByRole("textbox", { name: "Image caption" }));
  await page.keyboard.type("The sea");
  await keyboard(page, 0);
  await figure.locator("img").tap();
  await button(page, "Command palette").tap();
  await page.getByRole("combobox", { name: "Search commands" }).fill("alt text");
  await page.getByRole("option", { name: /Edit alt text/ }).tap();
  await expect(page.getByLabel("Image alternative text").getByRole("textbox")).toHaveValue("Blue");
  expect(await json(page)).toContain('"caption":"The sea"');
});

test("with a mouse there is no palette button and no Merge in the table panel", async ({ browser }) => {
  const page = await browser.newPage({ viewport: size, hasTouch: false });
  await write(page, [line("before"), table], 12);
  await expect(button(page, "Command palette")).toHaveCount(0);
  if (!await button(page, "Table controls").count()) await button(page, "More formatting").click();
  await button(page, "Table controls").click();
  await expect(button(page, "Delete table")).toBeVisible();
  await expect(button(page, "Merge cells")).toHaveCount(0);
  await page.close();
});

test.describe("words that come through composition", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "only Chromium can be told to compose");

  test("predictive text, a correction and dictation keep every letter in the text, a footnote, a comment and Find", async ({ page }) => {
    await write(page, [line("")]);
    const client = await page.context().newCDPSession(page);
    const compose = async (...steps: string[]) => {
      const last = steps.pop()!;
      for (const text of steps) await client.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
      await client.send("Input.insertText", { text: last });
    };
    const text = () => editor(page).evaluate((el: any) => el.editor.getText());
    await compose("t", "te", "teh", "the");
    await compose(" ");
    await compose("c", "ca", "café");
    // Dashes and quotes, typed and composed.
    await compose(" ", " -", " --");
    await compose(" ");
    await compose("a whole sentence, spoken in one go. ");
    expect(await text()).toMatch(/^the café (--|–|—) a whole sentence, spoken in one go. $/);

    await page.locator('.group-title', { hasText: /^Research$/ }).tap();
    await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).tap();
    await button(page, "Insert footnote at cursor").tap();
    const note = page.getByLabel("Footnote 1 text");
    await expect(note).toBeFocused();
    await compose("s", "se", "see");
    await compose(" ", " p", " page");
    await compose(" 12");
    await expect(note).toHaveValue("see page 12");
    await button(page, "Close research").tap();

    await select(page, "café");
    await button(page, "Comment on selection").tap();
    const card = page.locator(".comment-layer").getByRole("textbox", { name: "Comment", exact: true });
    await compose("w", "wh", "which");
    await compose(" ", " o", " one?");
    await expect(card).toHaveValue("which one?");
    await page.locator(".comment-layer").getByRole("button", { name: "Save", exact: true }).tap();

    await button(page, "Command palette").tap();
    await page.getByRole("combobox", { name: "Search commands" }).fill("Find");
    await page.getByRole("option", { name: /^Find/ }).first().tap();
    const find = page.getByRole("textbox", { name: "Find", exact: true });
    await expect(find).toBeFocused();
    await compose("s", "sp", "spoken");
    await expect(find).toHaveValue("spoken");
    await expect(page.locator(".find-count")).toHaveText("1 of 1");
  });
});
