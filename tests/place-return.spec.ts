import { expect, test, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";
import { showTuckedSidebar } from "./helpers/settings";
import { setPageView } from "./pages-helpers";

// Coming back to a section returns to the same line and caret, until quit (card A3). Every position is read from the
// drawn text itself (a DOM range over one character), never through the app's own measuring.

const WORDS = "alpha beta gamma delta evidence measure margin".split(" ");
const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
/** 60 numbered paragraphs, each section's own. */
const chapter = (name: string) => Array.from({ length: 60 }, (_, i) =>
  para(`${name} ${i + 1} ${Array.from({ length: 30 + ((i + 1) % 5) * 9 }, (_, j) => WORDS[(j * 3 + i) % 7]).join(" ")}.`));
const VIEWS = [["Page view", true], ["Continuous", false]] as const;

const editorOf = (page: Page, pane = 0) => page.locator(".writer .ProseMirror").nth(pane);
const row = (page: Page, title: string) => page.locator(".sidebar .entry-main").filter({ hasText: new RegExp(`^${title}$`) });
const heading = (page: Page, title: string) => page.locator(".group-title").filter({ hasText: new RegExp(`^${title}$`) });

/** Layout, page breaks and any hold have finished: the scroll position and the paper have been still for 12 frames. */
const settle = (page: Page) => page.evaluate(() => new Promise<void>((resolve) => {
  let last = "";
  let still = 0;
  let frames = 0;
  const step = () => {
    const now = [...document.querySelectorAll<HTMLElement>(".writer-scroll")]
      .map((sc) => `${sc.scrollTop} ${sc.scrollHeight} ${sc.clientWidth} ${sc.querySelector(".editor-paper")?.getBoundingClientRect().width}`).join();
    still = now === last ? still + 1 : 0;
    last = now;
    if (still >= 12 || ++frames > 600) resolve();
    else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}));

type Seen = {
  text: string;
  from: number;
  to: number;
  caretText: string;
  focused: boolean;
  scrollTop: number;
  height: number;
  /** The highest line on screen: its position, and the middle and the height of the line in drawn px from the view's top. */
  top: { pos: number; y: number; line: number };
  /** The same of the line at `at` (the caret's when none is asked for). */
  line: { y: number; line: number };
};
/** What the writer sees and where the caret is, in one pane. `at`: also measure the line at this position. */
const see = (page: Page, at?: number, pane = 0): Promise<Seen> => editorOf(page, pane).evaluate((el: any, at: number | undefined) => {
  const { view } = el.editor;
  const { doc, selection } = view.state;
  const sc = el.closest(".writer-scroll") as HTMLElement;
  const box = sc.getBoundingClientRect();
  const lineAt = (pos: number) => {
    const $pos = doc.resolve(pos);
    const from = pos === $pos.end() && pos > $pos.start() ? pos - 1 : pos;
    const a = view.domAtPos(from, 1);
    const b = view.domAtPos(from + 1, -1);
    const range = document.createRange();
    range.setStart(a.node, a.offset);
    range.setEnd(b.node, b.offset);
    const r = range.getClientRects()[0];
    return { y: (r.top + r.bottom) / 2 - box.top, line: r.bottom - r.top };
  };
  let top = { pos: -1, y: 0, line: 0 };
  doc.descendants((node: any, pos: number) => {
    if (top.pos >= 0 || !node.isTextblock || !node.content.size) return top.pos < 0;
    if ((view.nodeDOM(pos) as HTMLElement).getBoundingClientRect().bottom <= box.top) return false;
    for (let p = pos + 1; p < pos + node.nodeSize - 1 && top.pos < 0; p++) {
      const line = lineAt(p);
      if (line.y > 0) top = { pos: p, ...line };
    }
    return false;
  });
  return {
    text: doc.textContent, from: selection.from, to: selection.to, caretText: selection.$from.parent.textContent,
    focused: view.hasFocus(), scrollTop: sc.scrollTop, height: sc.clientHeight, top, line: lineAt(at ?? selection.from),
  };
}, at);

/** Puts the caret 5 characters into the paragraph that starts with `start` and scrolls the line at `at` (that caret's when
 *  none is given) to `share` of the view's height. */
async function leaveAt(page: Page, start: string, share: number, at = start, pane = 0) {
  await editorOf(page, pane).evaluate((el: any, [start, share, at]: [string, number, string]) => {
    const { editor } = el;
    const find = (text: string) => {
      let found = -1;
      editor.state.doc.descendants((node: any, pos: number) => {
        if (found < 0 && node.textContent.startsWith(`${text} `)) found = pos + 6;
        return false;
      });
      return found;
    };
    editor.view.dom.focus({ preventScroll: true });
    editor.commands.setTextSelection(find(start));
    const sc = el.closest(".writer-scroll") as HTMLElement;
    sc.scrollTop += editor.view.coordsAtPos(find(at)).top - sc.getBoundingClientRect().top - sc.clientHeight * share;
  }, [start, share, at] as [string, number, string]);
  await settle(page);
  return see(page, undefined, pane);
}

async function openRow(page: Page, title: string) {
  await showTuckedSidebar(page);
  await row(page, title).click();
}
/** Opens another section and waits until its text has replaced this one's. */
async function away(page: Page, title = "Section 2", text = "Beta 1 ") {
  await openRow(page, title);
  await expect(editorOf(page)).toContainText(text);
  await settle(page);
}
async function back(page: Page, title = "Section 1", text = "Alpha 1 ") {
  await openRow(page, title);
  await expect(editorOf(page)).toContainText(text);
  await settle(page);
}

/** The view and the caret are where they were: the top line within one line's height, the same selection, the keyboard. */
async function expectSame(page: Page, was: Seen, label: string, pane = 0) {
  const now = await see(page, was.top.pos, pane);
  expect.soft(Math.abs(now.line.y - was.top.y), `${label}: the top line was at ${Math.round(was.top.y)} px and is at ${Math.round(now.line.y)}`).toBeLessThanOrEqual(was.top.line);
  expect.soft([now.from, now.to], `${label}: the caret`).toEqual([was.from, was.to]);
  expect.soft(now.focused, `${label}: the text has the keyboard`).toBe(true);
}
/** One letter typed now lands at the caret's old place. */
async function expectTypedAt(page: Page, was: Seen, pane = 0) {
  const { text } = await see(page, undefined, pane);
  const at = text.indexOf(was.caretText) + 5;
  await page.keyboard.press("Q");
  await expect.poll(async () => (await see(page, undefined, pane)).text).toBe(`${text.slice(0, at)}Q${text.slice(at)}`);
}

async function open(page: Page, paged = true) {
  await seedSections(page, { count: 3, blocks: (i) => chapter(["Alpha", "Beta", "Gamma"][i]) });
  await setPageView(page, paged);
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
}
/** Changes the stored project (every one of them) and opens it again. */
async function patchStored(page: Page, change: string) {
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await page.evaluate((change) => {
    for (const key of Object.keys(localStorage).filter((k) => k.startsWith("folio.preview.project."))) {
      const p = JSON.parse(localStorage.getItem(key)!);
      new Function("p", change)(p);
      localStorage.setItem(`folio.preview.project.${p.id}`, JSON.stringify(p));
    }
  }, change);
  await page.reload();
  await expect(editorOf(page)).toBeVisible();
  await settle(page);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

for (const [view, paged] of VIEWS) {
  test(`(a) ${view}: another section and back: the same line and caret, and a typed letter lands there`, async ({ page }) => {
    await open(page, paged);
    const was = await leaveAt(page, "Alpha 12", 0.5);
    await away(page);
    await back(page);
    await expectSame(page, was, "back");
    await expectTypedAt(page, was);
  });

  test(`(b) ${view}: the caret off screen: the view is at the line it was, the caret waits where it was`, async ({ page }) => {
    await open(page, paged);
    const was = await leaveAt(page, "Alpha 12", 0.05, "Alpha 45");
    expect(was.line.y, "the caret is off screen").toBeLessThan(0);
    await away(page);
    await page.evaluate(() => {
      const w = window as unknown as { __focusedAt: number[] };
      w.__focusedAt = [];
      document.addEventListener("focusin", (event) => {
        const el = event.target as Element;
        const sc = el.classList.contains("ProseMirror") ? el.closest(".writer-scroll") : null;
        if (!sc) return;
        w.__focusedAt.push(sc.scrollTop);
        queueMicrotask(() => w.__focusedAt.push(sc.scrollTop));
      });
    });
    await back(page);
    const [before, after] = await page.evaluate(() => (window as unknown as { __focusedAt: number[] }).__focusedAt);
    expect.soft(before, "the line is put back before the text takes the keyboard").toBeGreaterThan(1000);
    expect.soft(after, "taking the keyboard scrolls nothing").toBe(before);
    await expectSame(page, was, "back");
    expect.soft((await see(page)).caretText).toContain("Alpha 12 ");
    await expectTypedAt(page, was);
  });

  test(`(c) ${view}: scrolled down and back to the top: it opens at the top, the caret where it was`, async ({ page }) => {
    await open(page, paged);
    await leaveAt(page, "Alpha 20", 0.05, "Alpha 50");
    await editorOf(page).evaluate((el) => { el.closest(".writer-scroll")!.scrollTop = 0; });
    await settle(page);
    const was = await see(page);
    await away(page);
    await back(page);
    expect.soft((await see(page)).scrollTop).toBe(0);
    await expectSame(page, was, "back");
  });

  test(`(h) ${view}: another height: the line keeps its share of the view, and the top stays the top`, async ({ page }) => {
    await open(page, paged);
    const was = await leaveAt(page, "Alpha 30", 1 / 3);
    await away(page);
    const second = await leaveAt(page, "Beta 30", 0.05, "Beta 1");
    await editorOf(page).evaluate((el) => { el.closest(".writer-scroll")!.scrollTop = 0; });
    await settle(page);
    await openRow(page, "Section 3");
    await expect(editorOf(page)).toContainText("Gamma 1 ");
    await page.setViewportSize({ width: 1440, height: 640 });
    await settle(page);
    await back(page);
    const now = await see(page);
    expect(now.height, "the view is lower").toBeLessThan(was.height - 200);
    expect.soft([now.from, now.to]).toEqual([was.from, was.to]);
    expect.soft(Math.abs(now.line.y - (was.line.y / was.height) * now.height), `the line is at ${Math.round(now.line.y)} px of ${now.height}, was ${Math.round(was.line.y)} of ${was.height}`)
      .toBeLessThanOrEqual(now.line.line);
    await away(page);
    const top = await see(page);
    expect.soft(top.scrollTop, "a place left at the top").toBe(0);
    expect.soft([top.from, top.to]).toEqual([second.from, second.to]);
  });
}

test("(a) Page view: the line is in its place in every frame drawn, page breaks or not", async ({ page }) => {
  await open(page);
  const was = await leaveAt(page, "Alpha 12", 0.5);
  await away(page);
  await page.evaluate((pos) => {
    const w = window as unknown as { __drawn: number[] };
    w.__drawn = [];
    let frames = 0;
    const read = () => {
      const el = document.querySelector(".writer .ProseMirror") as any;
      if (el?.textContent.startsWith("Alpha 1 ")) w.__drawn.push(el.editor.view.coordsAtPos(pos).top - el.closest(".writer-scroll").getBoundingClientRect().top);
    };
    const step = () => {
      const after = new MessageChannel(); // a task of its own: after everything this frame still does before it is drawn
      after.port1.onmessage = read;
      after.port2.postMessage(0);
      if (++frames < 40) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, was.from);
  await back(page);
  const drawn = await page.evaluate(() => (window as unknown as { __drawn: number[] }).__drawn);
  expect(drawn.length).toBeGreaterThan(5);
  const off = drawn.map((top) => Math.round(top + was.line.line / 2 - was.line.y));
  expect(Math.max(...off.map(Math.abs)), `px from its place, frame by frame: ${off.join(" ")}`).toBeLessThanOrEqual(was.line.line);
});

test("(h) left at the top with the caret low on the first screen: a lower view still shows the caret's line", async ({ page }) => {
  await open(page, false);
  await leaveAt(page, "Alpha 5", 0, "Alpha 1");
  await editorOf(page).evaluate((el) => { el.closest(".writer-scroll")!.scrollTop = 0; });
  await settle(page);
  const was = await see(page);
  expect(was.line.y).toBeGreaterThan(was.height * 0.4);
  expect(was.line.y).toBeLessThan(was.height);
  await away(page);
  await page.setViewportSize({ width: 1440, height: 480 });
  await settle(page);
  await back(page);
  const now = await see(page);
  expect(Math.abs(now.line.y - (was.line.y / was.height) * now.height)).toBeLessThanOrEqual(now.line.line);
});

const PLACES: Record<string, { out(page: Page): Promise<void>; back(page: Page): Promise<void> }> = {
  "the Bibliography": {
    out: async (page) => {
      await openRow(page, "Bibliography");
      await expect(page.locator(".bibliography-page")).toBeVisible();
    },
    back: (page) => openRow(page, "Section 1"),
  },
  "the Comments page": {
    out: async (page) => {
      await showTuckedSidebar(page);
      await heading(page, "Comments").click();
      await expect(page.locator(".writer")).toHaveCount(0);
    },
    back: (page) => openRow(page, "Section 1"),
  },
  "the Projects page": {
    out: async (page) => {
      await page.getByRole("button", { name: "Projects", exact: true }).click();
      await expect(page.locator(".writer")).toHaveCount(0);
    },
    back: (page) => page.locator(".project-row").filter({ hasText: "Scroll trial" }).locator("button").first().click(),
  },
  "a saved version": {
    out: async (page) => {
      await page.locator(".versions").getByRole("button", { name: /Keep this/ }).click();
      await expect(page.locator(".version-pages")).toBeVisible();
    },
    back: (page) => page.getByRole("button", { name: "Back to the manuscript" }).click(),
  },
};
for (const [name, place] of Object.entries(PLACES)) {
  test(`(a) through ${name} and back: the same line and caret`, async ({ page }) => {
    await open(page);
    await patchStored(page, `p.research = { sources: [{ id: "s1", kind: "book", title: "Coastal Methods", authors: ["Tunde Okafor"], publisher: "Harbor Press", year: "2019" }], footnotes: [], notes: [] };`);
    if (name === "a saved version") {
      await page.getByRole("button", { name: "Snapshot", exact: true }).click();
      await page.getByLabel("Snapshot name").fill("Keep this");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
    }
    const was = await leaveAt(page, "Alpha 12", 0.5);
    await place.out(page);
    await place.back(page);
    await expect(editorOf(page)).toContainText("Alpha 1 ");
    await settle(page);
    await expectSame(page, was, name);
    await expectTypedAt(page, was);
  });
}

test("(a) in a second pane: a section opened over and back returns to its line, and one on screen only gets the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await open(page);
  await row(page, "Section 2").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await settle(page);
  const left = await leaveAt(page, "Alpha 25", 0.05, "Alpha 40", 0);
  const right = await leaveAt(page, "Beta 12", 0.5, "Beta 12", 1);
  await openRow(page, "Section 3");
  await expect(editorOf(page, 1)).toContainText("Gamma 1 ");
  await settle(page);
  await openRow(page, "Section 2");
  await expect(editorOf(page, 1)).toContainText("Beta 1 ");
  await settle(page);
  await expectSame(page, right, "right pane", 1);
  await expectTypedAt(page, right, 1);
  await openRow(page, "Section 1");
  await settle(page);
  await expectSame(page, left, "left pane", 0);
  await expectTypedAt(page, left, 0);
});

test("(d) two projects whose sections have the same ids: each returns to its own line and caret", async ({ page }) => {
  await open(page);
  // The same sections, ids and text in a second project, so that only the project tells the two places apart.
  await patchStored(page, `p.title = "First book"; localStorage.setItem("folio.preview.project.11111111-0000-4000-8000-000000000000", JSON.stringify({ ...p, id: "11111111-0000-4000-8000-000000000000", title: "Second book" }));`);
  const openProject = async (title: string) => {
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await page.locator(".project-row").filter({ hasText: title }).locator("button").first().click();
    await expect(editorOf(page)).toContainText("Alpha 1 ");
    await settle(page);
  };
  const first = await leaveAt(page, "Alpha 12", 0.5);
  await away(page);
  await back(page);
  await expectSame(page, first, "first book");
  await openProject("Second book");
  const second = await leaveAt(page, "Alpha 25", 0.05, "Alpha 45");
  await away(page);
  await back(page);
  await expectSame(page, second, "second book");
  await openProject("First book");
  await expectSame(page, first, "first book again");
  await openProject("Second book");
  await expectSame(page, second, "second book again");
});

test("(e) edited while away: it opens at the top", async ({ page }) => {
  await open(page);
  await leaveAt(page, "Alpha 12", 0.05, "Alpha 45");
  // Section 3 is written in a second pane; the change reaches Section 1, which is not on screen, from outside its editor.
  await away(page);
  await row(page, "Section 3").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await page.getByRole("textbox", { name: "Search project" }).fill("Alpha 60 ");
  await page.locator(".find-hits").getByRole("button", { name: "Replace in project..." }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Replace with").fill("Omega 60 ");
  await dialog.getByRole("button", { name: "Replace all" }).click();
  await expect(page.locator(".notice")).toContainText("Replaced 1");
  await page.getByRole("textbox", { name: "Search project" }).fill("");
  await openRow(page, "Section 1");
  await expect(editorOf(page, 1)).toContainText("Omega 60 ");
  await settle(page);
  const now = await see(page, undefined, 1);
  expect(now.scrollTop).toBe(0);
  expect(now.caretText).toContain("Alpha 1 ");
  expect(now.focused).toBe(true);
});

test("(f) after a reload the place is gone", async ({ page }) => {
  await open(page);
  await leaveAt(page, "Alpha 12", 0.05, "Alpha 45");
  await away(page);
  await back(page);
  expect((await see(page)).scrollTop, "before the reload it returns").toBeGreaterThan(1000);
  await away(page);
  await page.reload();
  await expect(editorOf(page)).toBeVisible();
  await back(page);
  expect((await see(page)).scrollTop).toBe(0);
});

test("(g) an undo brings the caret into view", async ({ page }) => {
  await open(page);
  await page.getByRole("textbox", { name: "Search project" }).fill("Alpha 60 ");
  await page.locator(".find-hits").getByRole("button", { name: "Replace in project..." }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Replace with").fill("Omega 60 ");
  await dialog.getByRole("button", { name: "Replace all" }).click();
  await expect(editorOf(page)).toContainText("Omega 60 ");
  await page.getByRole("textbox", { name: "Search project" }).fill("");
  await leaveAt(page, "Alpha 30", 0.05, "Alpha 45");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editorOf(page)).toContainText("Alpha 60 ");
  await settle(page);
  const now = await see(page);
  expect(now.focused).toBe(true);
  expect(now.line.y).toBeGreaterThan(0);
  expect(now.line.y).toBeLessThan(now.height);
});

test("(g) a comment's jump wins over the place the section was left at", async ({ page }) => {
  await open(page);
  await leaveAt(page, "Alpha 30", 0.5);
  for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(async () => { const { from, to } = await see(page); return to - from; }).toBe(4);
  const comment = await see(page);
  await page.getByRole("button", { name: "Comment on selection" }).click();
  await page.getByLabel("Note", { exact: true }).fill("Look here");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  for (const from of ["another section", "the same section"]) {
    await back(page);
    await leaveAt(page, "Alpha 3", 0.05, "Alpha 50");
    if (from === "another section") await away(page);
    await heading(page, "Comments").click();
    await page.locator("article.feature-item").getByRole("button", { name: "Go to passage" }).click();
    await expect(editorOf(page)).toContainText("Alpha 1 ");
    await settle(page);
    const now = await see(page);
    expect.soft([now.from, now.to], from).toEqual([comment.from, comment.to]);
    expect.soft(now.line.y, from).toBeGreaterThan(0);
    expect.soft(now.line.y, from).toBeLessThan(now.height);
  }
});

test("(g) a hit in the sidebar's search wins over the place the section was left at", async ({ page }) => {
  await open(page);
  const was = await leaveAt(page, "Alpha 50", 0.5);
  await away(page);
  await page.getByRole("textbox", { name: "Search project" }).fill("Alpha 20 ");
  await page.locator(".find-hit[aria-label]").first().click();
  await expect(page.locator(".find-current")).toHaveText("Alpha 20 ");
  await settle(page);
  // The match is not scrolled to here, before this card or after it: only that the old caret does not come back over it.
  const now = await see(page);
  expect(now.caretText).toContain("Alpha 20 ");
  expect(now.to - now.from).toBe("Alpha 20 ".length);
  expect(now.from).not.toBe(was.from);
  await expect(page.locator(".find-input")).toBeFocused();
});

test("a picture left selected comes back selected, and a letter typed over it takes only the picture", async ({ page }) => {
  await seedSections(page, { count: 2, blocks: (i) => {
    const text = chapter(["Alpha", "Beta"][i]);
    return i ? text : [...text.slice(0, 20), { type: "image", attrs: { assetId: "a".repeat(64), alt: "" } }, ...text.slice(20)];
  } });
  await editorOf(page).evaluate((el: any) => {
    el.editor.state.doc.forEach((node: any, pos: number) => { if (node.type.name === "image") el.editor.chain().focus().setNodeSelection(pos).scrollIntoView().run(); });
  });
  await settle(page);
  await away(page);
  await back(page);
  const text = () => editorOf(page).evaluate((el: any) => el.editor.state.doc.textContent as string);
  const before = await text();
  await expect.soft(page.locator(".writer .ProseMirror-selectednode")).toHaveCount(1);
  await page.keyboard.press("Q");
  await expect.poll(text).toBe(before.replace("Alpha 21 ", "QAlpha 21 "));
});

for (const from of ["another section", "the same section"]) {
  test(`a double click on a row, to rename it, from ${from}: the view stays with the dialog open and after Save`, async ({ page }) => {
    await open(page);
    const was = await leaveAt(page, "Alpha 12", 0.05, "Alpha 45");
    if (from === "another section") await away(page);
    await showTuckedSidebar(page);
    await row(page, "Section 1").dblclick();
    await expect(page.getByRole("dialog").getByRole("textbox")).toBeFocused();
    await settle(page);
    expect.soft((await see(page)).scrollTop, "with the dialog open").toBeCloseTo(was.scrollTop, -1);
    await page.keyboard.press("End");
    await page.keyboard.type(" new");
    await page.keyboard.press("Enter");
    await expect(row(page, "Section 1 new")).toBeVisible();
    await settle(page);
    const now = await see(page);
    expect.soft(now.scrollTop, "after Save").toBeCloseTo(was.scrollTop, -1);
    expect.soft([now.from, now.to]).toEqual([was.from, was.to]);
    expect.soft(now.text, "nothing was typed into the text").toBe(was.text);
  });
}

test("a second click, or a dialog, before a slow section has been put back: its place is kept, the dialog keeps the keyboard", async ({ page }) => {
  await open(page);
  const was = await leaveAt(page, "Alpha 12", 0.05, "Alpha 45");
  await away(page);
  // All in one task, as when the clicks wait for a long section's first drawing.
  await row(page, "Section 1").evaluate((el: HTMLElement) => {
    el.click();
    return Promise.resolve().then(() => { el.click(); el.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
  });
  await expect(page.getByRole("dialog")).toBeVisible();
  await settle(page);
  await expect(page.getByRole("dialog").getByRole("textbox")).toBeFocused();
  const now = await see(page);
  expect.soft(now.scrollTop).toBeCloseTo(was.scrollTop, -1);
  expect.soft([now.from, now.to]).toEqual([was.from, was.to]);
});

test("Scroll through sections waiting behind a split: a row pressed on the Comments page gives the line, the caret and the keyboard back", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await seedSections(page, { count: 3, scroll: true, blocks: (i) => chapter(["Alpha", "Beta", "Gamma"][i]) });
  await row(page, "Section 2").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await settle(page);
  const was = await leaveAt(page, "Beta 30", 0.5, "Beta 30", 1);
  await heading(page, "Comments").click();
  await expect(page.locator(".writer")).toHaveCount(0);
  await openRow(page, "Section 2");
  await expect(editorOf(page, 1)).toContainText("Beta 1 ");
  await settle(page);
  await expectSame(page, was, "right pane", 1);
  await expectTypedAt(page, was, 1);
});
