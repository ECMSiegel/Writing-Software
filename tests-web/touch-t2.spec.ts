import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "../tests/pages-helpers";
import { png } from "../tests/helpers/png";

// T2: writing by touch on an iPad. No engine here has an on-screen keyboard: `keyboard` fakes the one thing an iPad tells
// the page about it, a visual viewport that is less high. Set PW_BROWSER=webkit for the same cases in WebKit: it is a
// Mac's, which says it has no touch points, so that number is an iPad's here, also in Chromium.

const size = { width: 1180, height: 820 };
test.use({ hasTouch: true, viewport: size, screen: size, actionTimeout: 5000 });
/** An iPad's keyboard lying down, with its row of words. */
const KEYS = 400;

const isTouch = (page: Page) => page.addInitScript(() => Object.defineProperty(navigator, "maxTouchPoints", { get: () => 5 }));
test.beforeEach(({ page }) => isTouch(page));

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
  // WebKit's own window is measured in the pinched page's px.
  const { clientWidth, clientHeight } = document.documentElement;
  Object.defineProperty(window, "innerHeight", { configurable: true, get: () => clientHeight / scale });
  Object.defineProperty(window, "innerWidth", { configurable: true, get: () => clientWidth / scale });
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

  test("an open panel keeps to the room above it, and a pinch leaves the panel alone", async ({ page }) => {
    await write(page, LONG);
    await button(page, "More formatting").tap();
    const panel = page.locator(".popover").first();
    await expect(panel).toBeVisible();
    const keys = 560;
    await keyboard(page, keys);
    await expect.poll(async () => (await box(panel)).bottom).toBeLessThanOrEqual(size.height - keys);
    await settled(page);
    const before = await box(panel);
    await keyboard(page, keys, { scale: 2 });
    await settled(page);
    expect(await box(panel)).toEqual(before);
  });

  test("a notice waits while it is up, however long, and is there whole afterwards", async ({ page }) => {
    await write(page, LONG);
    const notice = page.locator(".notice");
    await expect(notice).toContainText("only copy");
    const before = await box(notice);
    await keyboard(page, KEYS);
    await expect(notice).toHaveCount(0);
    // Over neither the toolbar, nor a comment on words high on the page, nor the line once the comment is cancelled.
    await select(page, "Line 2");
    await button(page, "Comment on selection").tap();
    const layer = page.locator(".comment-layer");
    await inSight(layer.getByRole("button", { name: "Save", exact: true }));
    await expect(notice).toHaveCount(0);
    await layer.getByRole("button", { name: "Cancel", exact: true }).tap();
    await expect(layer.getByRole("textbox", { name: "Comment", exact: true })).toHaveCount(0);
    await expect(notice).toHaveCount(0);
    await page.waitForTimeout(10_500); // longer than it stays: that time has not run
    await expect(notice).toHaveCount(0);
    await keyboard(page, 0);
    await expect(notice).toContainText("only copy");
    await expect(notice.getByRole("button", { name: "Save a copy", exact: true })).toBeVisible();
    await expect.poll(() => box(notice)).toEqual(before);
  });

  test("no notice lies over the last row of an open panel", async ({ page }) => {
    await write(page, LONG);
    await expect(page.locator(".notice")).toContainText("only copy");
    await button(page, "More formatting").tap();
    const last = page.locator(".popover").first().getByRole("button", { name: "Prose check", exact: true });
    await expect(last).toBeVisible();
    await keyboard(page, KEYS);
    await expect(page.locator(".notice")).toHaveCount(0);
    await expect(last).toBeVisible();
  });

  test("a refused change is told at once: the keyboard goes, so that the notice shows", async ({ page }) => {
    await page.addInitScript(() => Object.assign(window, { __SAVE_GATE_TEST__: true }));
    await page.reload();
    await write(page, LONG);
    await keyboard(page, KEYS);
    await page.evaluate(async () => {
      const w = window as unknown as { __saveGate: { holdEdits(): Promise<() => void> }; letGo(): void };
      w.letGo = await w.__saveGate.holdEdits();
    });
    await page.keyboard.type("XX");
    await page.evaluate(() => (window as unknown as { letGo(): void }).letGo());
    // An iPad puts its keyboard away when nothing is typed in any more.
    await expect(editor(page)).not.toBeFocused();
    await keyboard(page, 0);
    await expect.poll(() => page.locator(".notice").textContent(), { timeout: 15_000 }).toContain("was not applied");
  });

  test("an error of saving is shown at once, above it", async ({ page }) => {
    await write(page, LONG);
    await keyboard(page, KEYS);
    await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException("full", "QuotaExceededError"); }; });
    await page.keyboard.type("more");
    await expect(page.locator(".error-banner")).toBeVisible();
    await inSight(page.locator(".error-banner"));
  });
});

test("with a mouse, a pinch leaves an open panel as it is", async ({ browser }) => {
  const page = await browser.newPage({ viewport: size, hasTouch: false });
  await write(page, LONG);
  await button(page, "More formatting").click();
  const panel = page.locator(".popover").first();
  await expect(panel).toBeVisible();
  await settled(page);
  const before = await box(panel);
  await keyboard(page, 0, { scale: 3 });
  await settled(page);
  expect(await box(panel)).toEqual(before);
  await page.close();
});

test("a second tap on the palette's button closes the palette", async ({ page }) => {
  await write(page, [line("one")]);
  const search = page.getByRole("combobox", { name: "Search commands" });
  await button(page, "Command palette").tap();
  await expect(search).toBeVisible();
  await button(page, "Command palette").tap();
  await expect(search).toHaveCount(0);
  await settled(page);
  await expect(search).toHaveCount(0);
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

type Point = { x: number; y: number };
/** Fingers on the glass: all that are down after the event. Chromium's are the engine's own touches; WebKit gets the page's events only. */
async function fingers(page: Page) {
  if (page.context().browser()!.browserType().name() === "chromium") {
    const client = await page.context().newCDPSession(page);
    return (type: "touchStart" | "touchMove" | "touchEnd", touchPoints: Point[]) =>
      client.send("Input.dispatchTouchEvent", { type, touchPoints: touchPoints.map((p, id) => ({ ...p, id })) });
  }
  return (type: string, points: Point[]) => page.evaluate(([type, points]) => {
    const w = window as any;
    const made = points.map(({ x, y }, n) => {
      const target = (type === "touchStart" ? w.down?.[n]?.target : w.down[n].target) ?? document.elementFromPoint(x, y)!;
      return { identifier: n, target, clientX: x, clientY: y };
    });
    const event = new Event(type.toLowerCase(), { bubbles: true, cancelable: true });
    Object.assign(event, { touches: made, changedTouches: made.length ? made.slice(-1) : w.down });
    (made.at(-1) ?? w.down[0]).target.dispatchEvent(event);
    w.down = made.length ? made : undefined;
  }, [type, points] as const);
}
/** A finger pressed, moved in eight steps and, unless `hold`, lifted. */
async function swipe(page: Page, from: Point, to: Point, { rest = 0, hold = false } = {}) {
  const touch = await fingers(page);
  await touch("touchStart", [from]);
  if (rest) await page.waitForTimeout(rest);
  for (let n = 1; n <= 8; n++) await touch("touchMove", [{ x: from.x + ((to.x - from.x) * n) / 8, y: from.y + ((to.y - from.y) * n) / 8 }]);
  if (!hold) await touch("touchEnd", []);
  return touch;
}
const widths = (page: Page) => editor(page).evaluate((el: any) => {
  const out: (number | null)[] = [];
  el.editor.state.doc.descendants((n: any) => { if (n.type.name === "tableCell") out.push(n.attrs.colwidth?.[0] ?? null); });
  return out;
});
const NONE = [null, null, null, null, null, null];
/** Just inside the right edge of the first cell. */
const edgeOf = async (page: Page) => {
  const b = (await editor(page).locator("td").first().boundingBox())!;
  return { x: b.x + b.width - 6, y: b.y + b.height / 2 };
};

test.describe("a column's edge", () => {
  // Each on a page of its own: a finger that comes down while the page still glides from the swipe before only stops it
  // (Chromium says so by a touch that cannot be cancelled), and then no case here would show anything.
  test.beforeEach(async ({ page }) => {
    await write(page, [line("before"), table, ...LONG], 1);
    await page.evaluate(() => window.addEventListener("touchstart", (e) => { (window as any).fresh = e.cancelable; }, { capture: true, passive: true }));
  });
  test.afterEach(async ({ page }) => expect(await page.evaluate(() => (window as any).fresh)).toBe(true));

  test("is pulled by a finger", async ({ page }) => {
    const first = editor(page).locator("td").first();
    const before = (await first.boundingBox())!.width;
    const edge = await edgeOf(page);
    await swipe(page, edge, { x: edge.x - 80, y: edge.y });
    const [a1, b1, , a2] = await widths(page);
    expect(a1).toBeGreaterThan(39);
    expect(a2).toBe(a1);
    expect(b1).toBeNull();
    expect((await first.boundingBox())!.width).toBeLessThan(before - 40);
    expect(await editor(page).evaluate((el: any) => el.editor.getText())).toContain("a1");
  });

  test("stays under a scroll that begins there", async ({ page }) => {
    const edge = await edgeOf(page);
    await swipe(page, edge, { x: edge.x + 8, y: edge.y + 60 });
    expect(await widths(page)).toEqual(NONE);
  });

  test("stays when the finger held still first", async ({ page }) => {
    const edge = await edgeOf(page);
    await swipe(page, edge, { x: edge.x - 48, y: edge.y }, { rest: 700 });
    expect(await widths(page)).toEqual(NONE);
  });

  test("stays when the finger trembled and held still first", async ({ page }) => {
    const edge = await edgeOf(page);
    const touch = await fingers(page);
    await touch("touchStart", [edge]);
    await touch("touchMove", [{ x: edge.x - 2, y: edge.y }]);
    await page.waitForTimeout(700); // the hold itself
    for (const by of [20, 40]) await touch("touchMove", [{ x: edge.x - by, y: edge.y }]);
    await touch("touchEnd", []);
    expect(await widths(page)).toEqual(NONE);
  });

  test("stays while words are selected, whose handle may be there", async ({ page }) => {
    await select(page, "a1");
    const edge = await edgeOf(page);
    await swipe(page, edge, { x: edge.x - 48, y: edge.y });
    expect(await widths(page)).toEqual(NONE);
  });
});

test("a second finger ends the pull there, and a later tap changes nothing", async ({ page }) => {
  await write(page, [line("before"), table, ...LONG]);
  const edge = await edgeOf(page);
  const at = { x: edge.x - 80, y: edge.y };
  const touch = await swipe(page, edge, at, { hold: true });
  await touch("touchStart", [at, { x: at.x + 200, y: at.y + 150 }]);
  await touch("touchEnd", []);
  const after = await widths(page);
  expect.soft(after[0]).toBeGreaterThan(39);
  await expect.soft(editor(page)).not.toHaveClass(/resize-cursor/);
  await page.touchscreen.tap(edge.x + 300, edge.y + 120);
  await settled(page);
  expect(await widths(page)).toEqual(after);
  await expect.soft(editor(page)).not.toHaveClass(/resize-cursor/);
});

test("the page stays where it is under a pull, also where it can go sideways", async ({ page }) => {
  await write(page, [line("before"), table, ...LONG]);
  // As in a pane too narrow for the page at its smallest.
  await page.addStyleTag({ content: ".is-paged { overflow-x: visible !important; } .editor-paper { margin-left: 600px !important; }" });
  const scroller = page.locator(".writer-scroll").first();
  await scroller.evaluate((el) => { el.scrollLeft = 150; });
  expect(await scroller.evaluate((el) => el.scrollLeft)).toBe(150);
  await settled(page);
  await page.evaluate(() => {
    (window as any).moves = [];
    window.addEventListener("touchmove", (e) => (window as any).moves.push(e.defaultPrevented), { passive: true });
  });
  const edge = await edgeOf(page);
  const wide = (await editor(page).locator("td").first().boundingBox())!.width;
  await swipe(page, edge, { x: edge.x - 80, y: edge.y });
  const moves = await page.evaluate(() => (window as any).moves as boolean[]);
  expect(moves.length).toBeGreaterThan(3);
  expect(moves).not.toContain(false);
  expect(await scroller.evaluate((el) => el.scrollLeft)).toBe(150);
  const now = (await editor(page).locator("td").first().boundingBox())!.width;
  expect(Math.abs(wide - 80 - now)).toBeLessThan(25);
});

test("words composed over picked cells: the picked cells keep theirs", async ({ page, browserName }) => {
  await write(page, [line("before"), table, line("after")]);
  const before = await json(page);
  await editor(page).locator("td", { hasText: "a1" }).tap();
  await handles(page, "a1", "b1");
  await expect(page.locator(".selectedCell")).toHaveCount(2);
  await handles(page, "b1", "b2");
  await expect(page.locator(".selectedCell")).toHaveCount(4);
  await page.waitForTimeout(600); // another step for undo
  if (browserName === "chromium") {
    const client = await page.context().newCDPSession(page);
    for (const text of ["t", "th", "the"]) await client.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
    await client.send("Input.insertText", { text: "the" });
    await expect(editor(page).locator("td")).toHaveText(["a1", "b1", "c1", "a2", "the", "c2"]);
    await settled(page);
    await page.keyboard.press("ControlOrMeta+z");
  } else {
    // WebKit cannot be told to compose: only what the editor does when a composition begins.
    await editor(page).evaluate((el) => {
      el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true, data: "" }));
      el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "" }));
    });
    await settled(page);
  }
  expect(await json(page)).toBe(before);
});

async function picture(page: Page) {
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
  return figure;
}

test("a picture: a tap selects it, its caption is typed in place, and its alt text is in the palette", async ({ page }) => {
  const figure = await picture(page);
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

test("a picture's corner is taken from beside its square", async ({ page }) => {
  const figure = await picture(page);
  const img = figure.locator("img");
  await img.scrollIntoViewIfNeeded();
  const b = (await img.boundingBox())!;
  const from = { x: b.x + b.width + 13, y: b.y + b.height + 13 };
  if (page.context().browser()!.browserType().name() === "chromium") await swipe(page, from, { x: from.x - 50, y: from.y });
  else await page.evaluate(({ x, y }) => {
    Element.prototype.setPointerCapture = () => {}; // refuses a pointer that the page made up
    const target = document.elementFromPoint(x, y)!;
    for (const [type, clientX] of [["pointerdown", x], ["pointermove", x - 50], ["pointerup", x - 50]] as const)
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: "touch", clientX, clientY: y }));
  }, from);
  await expect.poll(async () => (await img.boundingBox())!.width).toBeLessThan(b.width - 60);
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
