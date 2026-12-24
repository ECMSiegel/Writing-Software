import { expect, test, type Locator, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";
import { showTuckedSidebar } from "./helpers/settings";
import { setPageView, setZoom, togglePageView } from "./pages-helpers";

// The line being read stays at the same height when panels, zoom or the window change the page (card A1).
// "The line" is the caret's when it is on screen, else the line at the top of the view. Every position here is read from
// the drawn text itself (a DOM range over one character), never through the app's own measuring.

type Lang = "en" | "he" | "ar";
const WORDS: Record<Lang, string> = {
  en: "alpha beta gamma delta evidence measure margin",
  he: "שלום עולם ספר מלים ארוכות דוגמה שורה",
  ar: "مرحبا بالعالم كتاب كلمات طويلة مثال سطر",
};
const words = (lang: Lang, n: number) => {
  const list = WORDS[lang].split(" ");
  return Array.from({ length: n }, (_, i) => list[(i * 3 + n) % list.length]).join(" ");
};
const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const numbered = (lang: Lang, i: number) => para(`${lang === "en" ? "Paragraph" : WORDS[lang].split(" ")[0]} ${i} ${words(lang, 30 + (i % 5) * 9)}.`);

/** A tall cell beside a short one. */
const table = (lang: Lang) => ({
  type: "table",
  content: [{ type: "tableRow", content: [
    { type: "tableCell", content: Array.from({ length: 9 }, (_, i) => para(`${words(lang, 4)} ${i}`)) },
    { type: "tableCell", content: [para(words(lang, 3))] },
  ] }],
});

/** 60 paragraphs with the table between the 20th and the 21st. */
const chapter = (lang: Lang) => [
  ...Array.from({ length: 20 }, (_, i) => numbered(lang, i + 1)),
  table(lang),
  ...Array.from({ length: 40 }, (_, i) => numbered(lang, i + 21)),
];

const writer = (page: Page) => page.locator(".writer .ProseMirror").first();
const scroller = (page: Page) => page.locator(".writer-scroll").first();
const row = (page: Page, title: string) => page.locator(".sidebar .entry-main").filter({ hasText: new RegExp(`^${title}$`) });

async function frames(page: Page, n = 2) {
  await page.evaluate((count) => new Promise<void>((resolve) => {
    let left = count;
    const step = () => (--left <= 0 ? resolve() : requestAnimationFrame(step));
    requestAnimationFrame(step);
  }), n);
}

/** Layout, pagination and any hold have finished: the scroll position and the paper have been still for 12 frames. */
async function settle(page: Page) {
  await frames(page, 3);
  await page.evaluate(() => new Promise<void>((resolve) => {
    let last = "";
    let still = 0;
    let frames = 0;
    const step = () => {
      const sc = document.querySelector<HTMLElement>(".writer-scroll");
      const paper = sc?.querySelector<HTMLElement>(".editor-paper")?.getBoundingClientRect();
      const now = `${sc?.scrollTop} ${sc?.scrollHeight} ${sc?.clientWidth} ${paper?.width} ${paper?.left}`;
      still = now === last ? still + 1 : 0;
      last = now;
      if (still >= 12 || ++frames > 600) resolve();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }));
}

/** The middle and height of the character at `pos` in the window, in drawn px. */
const lineAt = (editor: Locator, pos: number) => editor.evaluate((el: any, at: number) => {
  const view = el.editor.view;
  const $pos = view.state.doc.resolve(at);
  const from = at === $pos.end() && at > $pos.start() ? at - 1 : at;
  const a = view.domAtPos(from, 1);
  const b = view.domAtPos(from + 1, -1);
  const range = document.createRange();
  range.setStart(a.node, a.offset);
  range.setEnd(b.node, b.offset);
  const r = range.getClientRects()[0];
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;visibility:hidden;width:100px;height:1px;zoom:0.5";
  document.body.appendChild(probe);
  let k = 1;
  if (probe.getBoundingClientRect().width > 75) for (let n = el as Element | null; n; n = n.parentElement) k *= parseFloat(getComputedStyle(n).zoom) || 1;
  probe.remove();
  return { mid: ((r.top + r.bottom) / 2) * k, height: (r.bottom - r.top) * k };
}, pos);

/** Where the text starts in the pane (below a pinned ruler strip) and where it ends, in window px. */
const viewEdges = (editor: Locator) => editor.evaluate((el: HTMLElement) => {
  const sc = el.closest<HTMLElement>(".writer-scroll")!;
  const box = sc.getBoundingClientRect();
  const strip = sc.querySelector(".ruler-strip")?.getBoundingClientRect();
  return { top: Math.max(box.top, strip?.height ? strip.bottom : -Infinity), bottom: box.bottom, height: box.height };
});

/** The position of the first character of the highest line whose middle is inside the view. */
async function topLinePos(editor: Locator): Promise<number> {
  const { top } = await viewEdges(editor);
  return editor.evaluate((el: any, viewTop: number) => {
    const view = el.editor.view;
    const probe = document.createElement("div");
    probe.style.cssText = "position:absolute;visibility:hidden;width:100px;height:1px;zoom:0.5";
    document.body.appendChild(probe);
    let k = 1;
    if (probe.getBoundingClientRect().width > 75) for (let n = el as Element | null; n; n = n.parentElement) k *= parseFloat(getComputedStyle(n).zoom) || 1;
    probe.remove();
    let best = -1;
    let bestMid = Infinity;
    view.state.doc.descendants((node: any, pos: number) => {
      if (!node.isTextblock) return true;
      const dom = view.nodeDOM(pos) as HTMLElement;
      const rect = dom.getBoundingClientRect();
      if (rect.bottom * k < viewTop || rect.top * k > bestMid) return false;
      const range = document.createRange();
      for (let at = pos + 1; at < pos + node.nodeSize - 1; at++) {
        const a = view.domAtPos(at, 1);
        const b = view.domAtPos(at + 1, -1);
        range.setStart(a.node, a.offset);
        range.setEnd(b.node, b.offset);
        const r = range.getClientRects()[0];
        if (!r) continue;
        const mid = ((r.top + r.bottom) / 2) * k;
        if (mid > viewTop + 1 && mid < bestMid - 1) {
          best = at;
          bestMid = mid;
        }
        if (mid >= bestMid - 1) break;
      }
      return false;
    });
    return best;
  }, top);
}

/** A position `into` characters into the textblock that starts with `start`. */
const posIn = (editor: Locator, start: string, into = 3) => editor.evaluate((el: any, [text, by]: [string, number]) => {
  let found = -1;
  el.editor.state.doc.descendants((node: any, pos: number) => {
    if (found < 0 && node.isTextblock && node.textContent.startsWith(text)) found = pos + 1 + (by < 0 ? node.content.size : by);
    return found < 0;
  });
  return found;
}, [start, into] as [string, number]);

/** Puts the caret at `pos` and focuses the writer, without scrolling. */
const caretAt = (editor: Locator, pos: number) => editor.evaluate((el: any, at: number) => {
  el.editor.commands.setTextSelection(at);
  el.editor.view.dom.focus({ preventScroll: true });
}, pos);

/** Scrolls so that the line at `pos` sits `share` of the way down the view. */
async function scrollLineTo(page: Page, editor: Locator, pos: number, share: number) {
  for (let i = 0; i < 3; i++) {
    const [{ top, bottom }, line] = [await viewEdges(editor), await lineAt(editor, pos)];
    await editor.evaluate((el: HTMLElement, by: number) => { el.closest(".writer-scroll")!.scrollTop += by; }, line.mid - (top + (bottom - top) * share));
    await frames(page, 3);
  }
  await settle(page);
}

type Setup = { lang?: Lang; paged: boolean; caret: "on" | "off" | "end" };

/** Two sections of the chapter, the first open. Returns the position to hold once the view is scrolled. */
async function open(page: Page, { lang = "en", paged, caret }: Setup) {
  await seedSections(page, { count: 2, blocks: () => chapter(lang) });
  await setPageView(page, paged);
  const editor = writer(page);
  const first = lang === "en" ? "Paragraph" : WORDS[lang].split(" ")[0];
  if (caret === "off") {
    await caretAt(editor, await posIn(editor, `${first} 3 `));
    await scrollLineTo(page, editor, await posIn(editor, `${first} 30 `), 0.1);
    const pos = await topLinePos(editor);
    expect(pos, "a line at the top of the view").toBeGreaterThan(0);
    return { editor, pos };
  }
  const pos = await posIn(editor, `${first} 30 `, caret === "end" ? -1 : 3);
  await caretAt(editor, pos);
  await scrollLineTo(page, editor, pos, 0.5);
  return { editor, pos };
}

/** Runs `change` and checks that the line at `pos` is at the same height, within one line. Where a change puts something
 *  over that height (a second pane brings a header down over the view's top), the line is expected just below it. */
async function holds(page: Page, editor: Locator, pos: number, label: string, change: () => Promise<unknown>) {
  const before = await lineAt(editor, pos);
  await change();
  await settle(page);
  const after = await lineAt(editor, pos);
  const limit = Math.max(before.height, after.height);
  const wanted = Math.max(before.mid, (await viewEdges(editor)).top + after.height / 2);
  test.info().annotations.push({ type: label, description: `moved ${Math.round(after.mid - before.mid)} px (line ${Math.round(limit)} px)` });
  expect.soft(Math.abs(after.mid - wanted), `${label}: the line moved ${Math.round(after.mid - before.mid)} px`).toBeLessThanOrEqual(limit);
}

async function openResearch(page: Page) {
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-aside")).toBeVisible();
}
async function closeResearch(page: Page) {
  await page.getByRole("button", { name: "Close research" }).click();
  await expect(page.locator(".research-aside")).toHaveCount(0);
}
async function openSecondPane(page: Page) {
  await showTuckedSidebar(page);
  await row(page, "Section 2").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
}
async function closeSecondPane(page: Page) {
  await page.getByRole("button", { name: /^Close .* pane$/ }).last().click();
  await expect(page.getByRole("separator", { name: "Resize split view" })).toHaveCount(0);
}
/** Drags a divider `by` px sideways, in steps, as a hand does. */
async function drag(page: Page, name: string, by: number) {
  const box = (await page.getByRole("separator", { name }).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(x + (by * i) / 12, y);
    await frames(page, 1);
  }
  await page.mouse.up();
}
const focusMode = (page: Page) => page.keyboard.press("Shift+ControlOrMeta+f");

/** Page view on or off with the one click a person makes. (A key pressed straight after it, as `togglePageView` does,
 *  would rightly end the hold while the page breaks are still coming.) */
async function toggleView(page: Page) {
  const button = page.getByRole("button", { name: "Page view", exact: true });
  if (await button.count()) return button.click();
  await page.getByRole("button", { name: "More formatting" }).click();
  await button.click();
  await settle(page);
  await page.keyboard.press("Escape");
}

/** Every change the card names, one after another, each checked on its own. */
async function everyChange(page: Page, editor: Locator, pos: number, paged: boolean) {
  await holds(page, editor, pos, "open Research", () => openResearch(page));
  await holds(page, editor, pos, "drag the panel divider 120 px", () => drag(page, "Resize side panel", -120));
  await holds(page, editor, pos, "close Research", () => closeResearch(page));
  await holds(page, editor, pos, "open a second pane", () => openSecondPane(page));
  await holds(page, editor, pos, "drag the split divider 120 px", () => drag(page, "Resize split view", 120));
  await holds(page, editor, pos, "close the second pane", () => closeSecondPane(page));
  await holds(page, editor, pos, "zoom to 125 %", () => setZoom(page, 125));
  await holds(page, editor, pos, "zoom back to 100 %", () => setZoom(page, 100));
  await holds(page, editor, pos, paged ? "Page view off" : "Page view on", () => toggleView(page));
  await holds(page, editor, pos, paged ? "Page view on again" : "Page view off again", () => toggleView(page));
  await holds(page, editor, pos, "Focus mode on", () => focusMode(page));
  await holds(page, editor, pos, "Focus mode off", () => focusMode(page));
}

for (const [width, height] of [[1440, 900], [2560, 1415]] as const) {
  for (const paged of [true, false]) {
    for (const caret of ["on", "off"] as const) {
      test(`${width}x${height}, ${paged ? "Page view" : "Continuous"}, caret ${caret} screen: the line holds`, async ({ page }) => {
        test.setTimeout(150_000);
        await page.setViewportSize({ width, height });
        const { editor, pos } = await open(page, { paged, caret });
        await everyChange(page, editor, pos, paged);
      });
    }
  }
}

for (const lang of ["he", "ar"] as const) {
  for (const paged of [true, false]) {
    for (const caret of ["end", "off"] as const) {
      test(`right to left (${lang}), ${paged ? "Page view" : "Continuous"}, caret ${caret === "end" ? "at a paragraph end" : "off screen"}: the line holds`, async ({ page }) => {
        test.setTimeout(150_000);
        await page.setViewportSize({ width: 1440, height: 900 });
        const { editor, pos } = await open(page, { lang, paged, caret });
        await everyChange(page, editor, pos, paged);
      });
    }
  }
}

/** A picture 420 px by 320 px, inserted before the paragraph that starts with `start` through the toolbar. */
async function insertPictureBefore(page: Page, editor: Locator, start: string) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 420;
    canvas.height = 320;
    const ink = canvas.getContext("2d")!;
    ink.fillStyle = "#789";
    ink.fillRect(0, 0, 420, 320);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await caretAt(editor, await posIn(editor, start, 0));
  const input = page.locator('input[aria-label="Insert image file"]');
  if (!(await input.count())) await page.getByRole("button", { name: "More formatting" }).click();
  await input.setInputFiles({ name: "p.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") });
  await page.getByRole("dialog", { name: "Image alternative text" }).getByRole("button", { name: "Insert" }).click(); // the alternative text may stay empty
  await expect(editor.locator("figure.doc-image img")).toBeVisible();
  if (await page.getByRole("dialog", { name: "More formatting" }).count()) await page.keyboard.press("Escape");
}

for (const paged of [true, false]) {
  test(`a picture above the line and a table at the top of the view, ${paged ? "Page view" : "Continuous"}: the line holds`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const { editor } = await open(page, { paged, caret: "on" });
    await insertPictureBefore(page, editor, "Paragraph 30 ");
    // The caret just under the picture.
    const below = await posIn(editor, "Paragraph 30 ");
    await caretAt(editor, below);
    await scrollLineTo(page, editor, below, 0.6);
    await everyChange(page, editor, below, paged);
    // The view's top inside the tall cell, the caret far above: the top line is found cell by cell.
    await caretAt(editor, await posIn(editor, "Paragraph 3 "));
    const cell = await posIn(editor, `${words("en", 4)} 3`, 0);
    await scrollLineTo(page, editor, cell, 0.02);
    const top = await topLinePos(editor);
    await holds(page, editor, top, "table at the top: open Research", () => openResearch(page));
    await holds(page, editor, top, "table at the top: close Research", () => closeResearch(page));
    await holds(page, editor, top, "table at the top: zoom to 125 %", () => setZoom(page, 125));
    await holds(page, editor, top, "table at the top: zoom back", () => setZoom(page, 100));
  });
}

/** Where the writer is, per keystroke: the scroll position and the caret's height in the view. */
const watching = (editor: Locator) => editor.evaluate((el: any) => {
  const sc = el.closest(".writer-scroll") as HTMLElement;
  return { scrollTop: sc.scrollTop, caret: el.editor.view.coordsAtPos(el.editor.state.selection.head).top - sc.getBoundingClientRect().top, height: sc.clientHeight };
});

for (const paged of [true, false]) {
  test(`typing across line ends and page ends with Research open, ${paged ? "Page view" : "Continuous"}: the view never goes back`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedSections(page, { count: 1, blocks: () => Array.from({ length: 14 }, (_, i) => numbered("en", i + 1)) });
    await setPageView(page, paged);
    const editor = writer(page);
    await openResearch(page);
    await settle(page);
    const end = await posIn(editor, "Paragraph 14 ", -1);
    await caretAt(editor, end);
    await scrollLineTo(page, editor, end, 0.8);
    let last = await watching(editor);
    const first = last.scrollTop;
    for (let i = 0; i < 260; i++) {
      await page.keyboard.press(i % 23 === 22 ? "Enter" : i % 5 === 4 ? "Space" : "m");
      if (i % 4) continue;
      await frames(page, 2);
      const now = await watching(editor);
      expect(now.scrollTop, `key ${i}: the view went back`).toBeGreaterThanOrEqual(last.scrollTop - 1);
      expect(now.caret, `key ${i}: the caret went above the view`).toBeGreaterThan(0);
      last = now;
    }
    expect(last.scrollTop, "the typing reached past the view's foot").toBeGreaterThan(first);
  });
}

// A page break worked out after a key moves the caret's line down a page: the view must stay, not follow it. (The page
// was just re-laid by Research, the case where a hold could still be listening.)
for (const paged of [true, false]) {
  test(`typing over a page end with room below, ${paged ? "Page view" : "Continuous"}: the view does not move`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedSections(page, { count: 1, blocks: () => Array.from({ length: 30 }, (_, i) => numbered("en", i + 1)) });
    await setPageView(page, paged);
    const editor = writer(page);
    // The end of the last paragraph above the first page break.
    const end = paged
      ? await editor.evaluate((el: any) => {
        const limit = el.querySelector(".page-spacer").getBoundingClientRect().top;
        let found = -1;
        el.editor.state.doc.descendants((node: any, pos: number) => {
          if (node.isTextblock && el.editor.view.nodeDOM(pos).getBoundingClientRect().bottom <= limit + 1) found = pos + node.nodeSize - 1;
          return !node.isTextblock;
        });
        return found;
      })
      : await posIn(editor, "Paragraph 8 ", -1);
    expect(end).toBeGreaterThan(0);
    // Away from the start of the text, so that opening Research is held (at the start nothing is).
    await caretAt(editor, end);
    await scrollLineTo(page, editor, end, 0.4);
    await openResearch(page);
    await settle(page);
    await caretAt(editor, end);
    await scrollLineTo(page, editor, end, 0.2);
    const start = await watching(editor);
    let last = start;
    let leapt = 0;
    for (let i = 0; i < 300 && last.caret < last.height * 0.8; i++) {
      await page.keyboard.press(i % 5 === 4 ? "Space" : "m");
      if (i % 4) continue;
      await frames(page, 3);
      const now = await watching(editor);
      expect(Math.abs(now.scrollTop - start.scrollTop), `key ${i}: the view moved`).toBeLessThanOrEqual(1);
      leapt = Math.max(leapt, now.caret - last.caret);
      last = now;
    }
    // In Page view the line crossed to the next page on the way.
    if (paged) expect(leapt, "the caret's line crossed a page end").toBeGreaterThan(80);
    else expect(last.caret).toBeGreaterThan(start.caret);
  });
}

/** A hold that never comes to rest: what is above the line grows a little every frame, the height only. */
async function restless(page: Page, stopWith: "wheel" | "keydown" | null) {
  return page.evaluate((how) => new Promise<{ atStop: number; after: number }>((resolve) => {
    const sc = document.querySelector<HTMLElement>(".writer-scroll")!;
    sc.style.overflowAnchor = "none";
    const filler = document.createElement("div");
    sc.insertBefore(filler, sc.firstChild);
    let n = 0;
    let atStop = 0;
    const step = () => {
      filler.style.height = `${++n * 4}px`;
      if (n === 8) {
        if (how === "wheel") sc.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
        if (how === "keydown") sc.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", bubbles: true }));
        atStop = sc.scrollTop;
      }
      if (n < 22) requestAnimationFrame(step);
      else resolve({ atStop, after: sc.scrollTop });
    };
    // A narrower writer starts the hold.
    document.querySelector<HTMLElement>(".writer")!.style.marginRight = "90px";
    requestAnimationFrame(step);
  }), stopWith);
}

for (const how of [null, "wheel", "keydown"] as const) {
  test(how ? `a ${how} while the line is being put back ends it` : "while the line is being put back, it is followed", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, { paged: false, caret: "on" });
    const { atStop, after } = await restless(page, how);
    if (how) expect(Math.abs(after - atStop), "nothing was written after the input").toBeLessThanOrEqual(1);
    else expect(after - atStop, "the control: the line is followed while it moves").toBeGreaterThan(20);
  });
}

test("letters typed in the same moment as a layout change: the line holds", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { editor, pos } = await open(page, { paged: false, caret: "on" });
  const before = await lineAt(editor, pos);
  await editor.evaluate((el: any) => {
    el.closest(".writer").style.marginRight = "420px";
    el.offsetHeight; // laid out, and no observer has run yet
    el.editor.view.dispatch(el.editor.state.tr.insertText("x"));
  });
  await settle(page);
  expect(Math.abs((await lineAt(editor, pos)).mid - before.mid)).toBeLessThanOrEqual(2);
});

test("a jump in the frames after a layout change is not taken back", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { editor, pos } = await open(page, { paged: false, caret: "on" });
  const far = await posIn(editor, "Paragraph 45 ");
  for (const wait of [1, 2, 3]) {
    await caretAt(editor, pos);
    await scrollLineTo(page, editor, pos, 0.5);
    await editor.evaluate(async (el: any, [to, n]: [number, number]) => {
      const writer = el.closest(".writer") as HTMLElement;
      writer.style.marginRight = writer.style.marginRight ? "" : "90px";
      for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame);
      el.editor.chain().setTextSelection(to).scrollIntoView().run();
    }, [far, wait] as [number, number]);
    await settle(page);
    const { top, bottom } = await viewEdges(editor);
    const { mid } = await lineAt(editor, far);
    expect.soft(mid > top && mid < bottom, `${wait} frames after: the place jumped to is on screen`).toBe(true);
  }
});

/** The writer narrows (or widens again) in the same moment as the next key, before any observer has seen it. */
const widthWithNextKey = (editor: Locator) => editor.evaluate((el: any) => {
  const change = (event: KeyboardEvent) => {
    if (event.key === "Meta" || event.key === "Control") return;
    window.removeEventListener("keydown", change, true);
    const writer = el.closest(".writer") as HTMLElement;
    writer.style.marginRight = writer.style.marginRight ? "" : "90px";
    writer.offsetHeight;
  };
  window.addEventListener("keydown", change, true);
});

/** Continuous view, the caret in paragraph 2, the view scrolled to paragraph 30. */
async function openAway(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { editor } = await open(page, { paged: false, caret: "off" });
  const read = await posIn(editor, "Paragraph 30 ");
  const away = async () => {
    await caretAt(editor, await posIn(editor, "Paragraph 2 "));
    await scrollLineTo(page, editor, read, 0.5);
  };
  await away();
  return { editor, read, away };
}
async function expectCaretOnScreen(editor: Locator, label: string) {
  const { top, bottom } = await viewEdges(editor);
  const { mid } = await lineAt(editor, await editor.evaluate((el: any) => el.editor.state.selection.head));
  expect.soft(mid > top && mid < bottom, `${label}: the caret is on screen (at ${Math.round(mid)})`).toBe(true);
}

test("an edit far from the view, in the same moment as a layout change, brings the caret into view and it stays there", async ({ page }) => {
  const { editor, away } = await openAway(page);
  for (const key of ["x", "Enter", "ControlOrMeta+z"]) {
    await away();
    await widthWithNextKey(editor);
    await page.keyboard.press(key);
    await settle(page);
    await expectCaretOnScreen(editor, key);
  }
});

test("Page Down in the same moment as a layout change still moves the view", async ({ page }) => {
  const { editor, away } = await openAway(page);
  for (const round of [1, 2, 3]) {
    await away();
    const before = await scroller(page).evaluate((el) => el.scrollTop);
    await widthWithNextKey(editor);
    await page.keyboard.press("PageDown");
    await settle(page);
    const { height } = await viewEdges(editor);
    expect.soft(await scroller(page).evaluate((el) => el.scrollTop) - before, `round ${round}`).toBeGreaterThan(height / 2);
  }
});

test("a wheel in the same moment as a layout change: the line moves by the wheel's distance and no more", async ({ page }) => {
  const { editor } = await openAway(page);
  for (const turn of [350, -350]) {
    const top = await topLinePos(editor);
    const before = await lineAt(editor, top);
    await editor.evaluate((el: any, by: number) => {
      const writer = el.closest(".writer") as HTMLElement;
      writer.style.marginRight = writer.style.marginRight ? "" : "420px";
      writer.offsetHeight; // the text is wrapped anew, and no observer has run yet
      el.dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: by }));
      el.closest(".writer-scroll").scrollTop += by;
    }, turn);
    await settle(page);
    const moved = (await lineAt(editor, top)).mid - before.mid;
    expect.soft(Math.abs(moved + turn), `wheel ${turn}: the line moved ${Math.round(moved)} px`).toBeLessThanOrEqual(before.height);
  }
});

test("the same caret asked for again in the frames after a layout change is not taken back", async ({ page }) => {
  const { editor, away } = await openAway(page);
  for (const wait of [0, 1, 2, 3]) {
    for (const how of ["scrollIntoView", "scrolled by the app"]) {
      await away();
      await editor.evaluate(async (el: any, [n, by]: [number, string]) => {
        const writer = el.closest(".writer") as HTMLElement;
        const sc = el.closest(".writer-scroll") as HTMLElement;
        writer.style.marginRight = writer.style.marginRight ? "" : "90px";
        writer.offsetHeight;
        for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame);
        const { editor } = el;
        const at = editor.state.selection.head;
        if (by === "scrollIntoView") return void editor.chain().setTextSelection(at).scrollIntoView().run();
        editor.commands.setTextSelection(at); // as "Go to passage" does: selected, then scrolled without the editor
        sc.scrollTop += editor.view.coordsAtPos(at).top - sc.getBoundingClientRect().top - 200;
      }, [wait, how] as [number, string]);
      await settle(page);
      await expectCaretOnScreen(editor, `${how}, ${wait} frames after`);
    }
  }
});

for (const paged of [true, false]) {
  test(`Find again after scrolling away, ${paged ? "Page view" : "Continuous"}: the match is on the screen`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { editor, pos } = await open(page, { paged, caret: "on" });
    await page.keyboard.press("ControlOrMeta+f");
    await page.locator(".find-input").fill("Paragraph 45 ");
    await settle(page);
    for (const [key, caret] of [["g", "still on the match"], ["f", "still on the match"], ["g", "moved"]]) {
      await page.keyboard.press("Escape");
      await settle(page);
      if (caret === "moved") await caretAt(editor, pos);
      await scrollLineTo(page, editor, pos, 0.5);
      const box = (await scroller(page).boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, -1150);
      await settle(page);
      await page.keyboard.press(`ControlOrMeta+${key}`);
      await expect(page.locator(".find-count")).toHaveText("1 of 1");
      await settle(page);
      const { top, bottom } = await viewEdges(editor);
      const match = await lineAt(editor, await posIn(editor, "Paragraph 45 "));
      expect.soft(match.mid - match.height / 2 >= top - 1 && match.mid + match.height / 2 <= bottom + 1, `Cmd+${key}, caret ${caret}: the match (at ${Math.round(match.mid)}) is on the screen`).toBe(true);
    }
  });
}

for (const caret of ["on", "off"] as const) {
  test(`the window's edge dragged in steps, caret ${caret} screen: the line holds`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { editor, pos } = await open(page, { paged: true, caret });
    for (const [label, from, to] of [["narrower", 1440, 1000], ["wider", 1000, 1440]] as const) {
      await holds(page, editor, pos, label, async () => {
        for (let i = 1; i <= 8; i++) await page.setViewportSize({ width: from + ((to - from) * i) / 8, height: 900 });
      });
    }
  });
}

// Home and End on a ruler's margin marker set the margin: the page changes and the view was not moved.
test("a margin set with Home on the ruler: the line holds", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { editor, pos } = await open(page, { paged: true, caret: "off" });
  const marker = page.getByRole("slider", { name: "Adjust left page margin" });
  if (!(await marker.count())) {
    await page.getByRole("button", { name: "Page setup", exact: true }).click();
    await page.getByRole("button", { name: "Ruler", exact: true }).click();
    await page.keyboard.press("Escape");
  }
  await expect(marker).toBeVisible();
  for (const key of ["End", "Home"]) {
    await marker.focus();
    await settle(page);
    const wide = await editor.evaluate((el: HTMLElement) => el.offsetWidth);
    await holds(page, editor, pos, key, () => page.keyboard.press(key));
    expect(await editor.evaluate((el: HTMLElement) => el.offsetWidth), "the text's width changed").not.toBe(wide);
  }
});

test("at the very top the view stays at the top while the caret is in the first line", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSections(page, { count: 1, blocks: () => chapter("en") });
  await setPageView(page, true);
  await caretAt(writer(page), 5);
  await scroller(page).evaluate((el) => { el.scrollTop = 0; });
  await settle(page);
  for (const change of [() => openResearch(page), () => closeResearch(page), () => setZoom(page, 125), () => setZoom(page, 100)]) {
    await change();
    await settle(page);
    expect(await scroller(page).evaluate((el) => el.scrollTop)).toBe(0);
  }
});

// The caret's run is smaller than the run that starts the line, so it starts lower on the screen.
for (const paged of [true, false]) {
  test(`at the very top, a first line of two sizes, ${paged ? "Page view" : "Continuous"}: zoom leaves the view at the top`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const first = { type: "paragraph", content: [
      { type: "text", text: "HEADWORD ", marks: [{ type: "textFormat", attrs: { fontSize: "28pt" } }] },
      { type: "text", text: "and then the small words" },
    ] };
    await seedSections(page, { count: 1, blocks: () => [first, ...chapter("en")] });
    await setPageView(page, paged);
    const editor = writer(page);
    const small = 16;
    await caretAt(editor, small);
    await scroller(page).evaluate((el) => { el.scrollTop = 0; });
    await settle(page);
    const [big, caret] = [await lineAt(editor, 1), await lineAt(editor, small)];
    expect(big.height, "the first run is the bigger one").toBeGreaterThan(caret.height * 1.5);
    expect(Math.abs(caret.mid - big.mid), "the caret is in the first line").toBeLessThan(big.height / 2);
    for (const zoom of [125, 100]) {
      await setZoom(page, zoom);
      await settle(page);
      expect.soft(await scroller(page).evaluate((el) => el.scrollTop), `zoom ${zoom} %`).toBe(0);
    }
  });
}

const run = (text: string, ...marks: unknown[]) => ({ type: "text", text, marks });
const line1 = (...content: unknown[]) => ({ type: "paragraph", attrs: { lineHeight: "1" }, content });
const script = (type: "superscript" | "subscript") => ({ type });
const pt28 = { type: "textFormat", attrs: { fontSize: "28pt" } };
/** One section that starts with `first`, not scrolled. */
async function openWith(page: Page, first: unknown, paged: boolean) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSections(page, { count: 1, blocks: () => [first, ...chapter("en")] });
  await setPageView(page, paged);
  return writer(page);
}
async function caretAtTop(page: Page, editor: Locator, pos: number) {
  await caretAt(editor, pos);
  await scroller(page).evaluate((el) => { el.scrollTop = 0; });
  await settle(page);
}

for (const [name, first, pos] of [
  ["a subscript after a superscript", line1(run("2", script("superscript")), run("abc", script("subscript")), run(" and more words")), 3],
  ["Hebrew", line1(run(words("he", 6))), 9],
  ["a table", table("en"), 6],
] as const) {
  for (const paged of [true, false]) {
    test(`at the very top, the caret in the first line, ${name}, ${paged ? "Page view" : "Continuous"}: zoom leaves the view at the top`, async ({ page }) => {
      const editor = await openWith(page, first, paged);
      await caretAtTop(page, editor, pos);
      for (const zoom of [125, 100]) {
        await setZoom(page, zoom);
        await settle(page);
        expect.soft(await scroller(page).evaluate((el) => el.scrollTop), `zoom ${zoom} %`).toBe(0);
      }
    });
  }
}

for (const [name, first] of [
  ["English", line1(run(words("en", 60)))],
  ["Hebrew", line1(run(words("he", 60)))],
  ["after a 28 pt headword", line1(run("HEADWORD ", pt28), run(words("en", 60)))],
] as const) {
  test(`at the very top, single spacing, the caret in the second line, ${name}: zoom holds that line`, async ({ page }) => {
    const editor = await openWith(page, first, false);
    const top = await lineAt(editor, 1);
    let pos = 2;
    for (let line = top; (line.mid + line.height / 2) <= top.mid + top.height / 2 + 2; pos++) line = await lineAt(editor, pos + 1);
    await caretAtTop(page, editor, pos + 1);
    const before = await lineAt(editor, pos + 1);
    await setZoom(page, 125);
    await settle(page);
    expect(await scroller(page).evaluate((el) => el.scrollTop), "the view moved to hold the line").toBeGreaterThan(0);
    expect(Math.abs((await lineAt(editor, pos + 1)).mid - before.mid)).toBeLessThanOrEqual(2);
  });
}

// At the smallest window the page goes from 68 % to 100 % when Research closes: a line low on the first screen would
// otherwise leave the window.
test("850x600, first screen, not scrolled: the caret's line holds when Research gives the page back", async ({ page }) => {
  await page.setViewportSize({ width: 850, height: 600 });
  await seedSections(page, { count: 1, blocks: () => chapter("en") });
  await setPageView(page, true);
  const editor = writer(page);
  await openResearch(page);
  if (await page.locator(".sidebar-shell.is-overlay.is-revealed").count()) await page.keyboard.press("Escape");
  await settle(page);
  const pos = await posIn(editor, "Paragraph 5 ");
  await caretAt(editor, pos);
  await settle(page);
  expect(await scroller(page).evaluate((el) => el.scrollTop)).toBe(0);
  await holds(page, editor, pos, "close Research", () => closeResearch(page));
  const { top, bottom } = await viewEdges(editor);
  const { mid } = await lineAt(editor, pos);
  expect(mid > top && mid < bottom, "the caret's line is on screen").toBe(true);
  await holds(page, editor, pos, "open Research again", () => openResearch(page));
});

test.describe("with Scroll through sections on", () => {
  async function openScrolling(page: Page, paged: boolean) {
    await seedSections(page, { count: 6, scroll: true, blocks: (i) => Array.from({ length: 16 }, (_, n) => numbered("en", i * 100 + n + 1)) });
    if (!paged) {
      await page.getByRole("textbox", { name: "Writing editor, Section 1", exact: true }).click();
      await togglePageView(page);
      await expect(page.locator(".is-continuous")).toBeVisible();
    }
    const editor = page.getByRole("textbox", { name: "Writing editor, Section 3", exact: true });
    await page.locator('.section-slot').nth(2).evaluate((el) => {
      const sc = el.closest(".writer-scroll")!;
      sc.scrollTop += el.getBoundingClientRect().top - sc.getBoundingClientRect().top;
    });
    await settle(page);
    const pos = await posIn(editor, "Paragraph 206 ");
    await editor.getByText("Paragraph 206 ").click();
    await caretAt(editor, pos);
    await scrollLineTo(page, editor, pos, 0.5);
    return { editor, pos };
  }

  for (const paged of [true, false]) {
    test(`${paged ? "Page view" : "Continuous"}: zoom keeps the caret's line, and typing never moves the view back`, async ({ page }) => {
      test.setTimeout(150_000);
      await page.setViewportSize({ width: 2560, height: 1415 });
      const { editor, pos } = await openScrolling(page, paged);
      await holds(page, editor, pos, "zoom to 125 %", () => setZoom(page, 125));
      await holds(page, editor, pos, "zoom back to 100 %", () => setZoom(page, 100));
      await holds(page, editor, pos, "open Research", () => openResearch(page));
      await holds(page, editor, pos, "close Research", () => closeResearch(page));
      const end = await posIn(editor, "Paragraph 212 ", -1);
      await caretAt(editor, end);
      await scrollLineTo(page, editor, end, 0.85);
      let last = await watching(editor);
      for (let i = 0; i < 160; i++) {
        await page.keyboard.press(i % 23 === 22 ? "Enter" : i % 5 === 4 ? "Space" : "m");
        if (i % 4) continue;
        await frames(page, 2);
        const now = await watching(editor);
        expect(now.scrollTop, `key ${i}: the view went back`).toBeGreaterThanOrEqual(last.scrollTop - 1);
        expect(now.caret, `key ${i}: the caret went above the view`).toBeGreaterThan(0);
        last = now;
      }
    });
  }
});
