import { expect, test, type Locator, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { COMMENT_KINDS, MANY_WORDS, seedComments, type CommentKind } from "./helpers/commentFixtures";
import { showComments } from "./helpers/commentView";
import { putComments, seedLong } from "./helpers/longComments";
import { seedSections } from "./helpers/sectionScroll";
import { setPageView, setZoom, settle } from "./pages-helpers";

// C8: the comment cards beside the page. Comment view is turned on, and a draft begun, through the store's test handle.

const TAB = process.env.PW_BROWSER === "webkit" ? "Alt+Tab" : "Tab";
type Draft = { id: string; text: string; quote: string; entryId: string } | null;
type View = { on: boolean; selectedId: string | null; draft: Draft; showResolved: boolean; deletedOpen: boolean; cardsMode: string };
const call = (page: Page, name: "setOn" | "select" | "setShowResolved", value: unknown) =>
  page.evaluate(([n, v]) => (window as any).__commentView[n as string](v), [name, value] as const);
const store = (page: Page): Promise<View> => page.evaluate(() => (window as any).__commentView.get());

const layer = (page: Page) => page.locator(".comment-layer");
const cards = (page: Page) => page.locator(".comment-layer > article");
const card = (page: Page, id: string) => page.locator(`.comment-layer > article[data-comment="${id}"]`);
const row = (page: Page, id: string) => page.locator(`.comment-layer .comment-row[data-comment="${id}"]`);
const draftBox = (page: Page) => page.locator(".comment-layer").getByRole("textbox", { name: "Comment", exact: true });
const editorBox = (page: Page, name = "Writing editor") => page.getByRole("textbox", { name, exact: true }).first();
const section = (page: Page, n: number) => page.locator(".sidebar").getByRole("button", { name: `Section ${n}`, exact: true });
const resolvedTick = (page: Page) => page.locator(".comment-layer").getByRole("checkbox", { name: /^Show resolved/ });
const measures = (page: Page) => layer(page).getAttribute("data-measures").then(Number);
const saved = (page: Page): Promise<{ id: string; text: string; quote: string; entryId: string; resolved: boolean; anchor?: any }[]> =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(key)!).annotations ?? [];
  });

async function open(page: Page, kinds: CommentKind[] = COMMENT_KINDS, opts: { many?: number; width?: number } = {}) {
  await page.setViewportSize({ width: opts.width ?? 2560, height: 1440 });
  const ids = await seedComments(page, kinds, opts);
  await call(page, "setOn", true);
  return ids as typeof ids & Record<CommentKind | "deleted2", string>;
}

/** Selects `words` (the `nth` time they stand) in an editor, as a writer would. */
async function selectWords(page: Page, words: string, nth = 0, box = editorBox(page)) {
  await box.focus();
  await editorCaughtUp(box);
  await box.evaluate((el: any, a) => {
    const found: number[] = [];
    el.editor.state.doc.descendants((n: any, pos: number) => {
      for (let at = n.text?.indexOf(a.words) ?? -1; at >= 0; at = n.text.indexOf(a.words, at + 1)) found.push(pos + at);
    });
    el.editor.commands.setTextSelection({ from: found[a.nth], to: found[a.nth] + a.words.length });
  }, { words, nth });
  await editorCaughtUp(box);
}
async function caretBefore(page: Page, words: string, box = editorBox(page)) {
  await selectWords(page, words, 0, box);
  await page.keyboard.press("ArrowLeft");
  await editorCaughtUp(box);
}

/** Begins a draft on the words selected in an editor, as "Comment on selection" will (C11). */
async function beginDraft(page: Page, words: string, nth = 0, box = editorBox(page), title = "Section 1") {
  await selectWords(page, words, nth, box);
  await box.evaluate((el: any, title) => {
    const { doc, selection } = el.editor.state;
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const entry = project.entries.find((e: any) => e.title === title);
    const { from, to } = selection;
    const text = (a: number, b: number) => doc.textBetween(Math.max(0, a), Math.min(b, doc.content.size), "\n");
    (window as any).__commentView.beginDraft({
      projectId: project.id, entryId: entry.id, quote: text(from, to),
      anchor: { version: 1, from, to, entryRevision: entry.contentRevision ?? 0, prefix: text(from - 48, from).slice(-48), suffix: text(to, to + 48).slice(0, 48), status: "attached" },
    });
  }, title);
  await expect(draftBox(page).last()).toBeFocused(); // another card can be open for Edit
}

/** The drawn top of the first letters of `words`, in px on screen. */
const wordsTop = (page: Page, words: string, nth = 0) =>
  page.evaluate(({ words, nth }) => {
    const probe = document.createElement("div");
    probe.style.cssText = "position:absolute;visibility:hidden;width:100px;height:1px;zoom:0.5";
    document.body.append(probe);
    const unzoomed = probe.getBoundingClientRect().width > 75;
    probe.remove();
    let left = nth;
    for (const surface of document.querySelectorAll(".writing-surface")) {
      const walk = document.createTreeWalker(surface, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = [];
      while (walk.nextNode()) nodes.push(walk.currentNode as Text);
      const text = nodes.map((n) => n.data).join("");
      let at = text.indexOf(words);
      while (at >= 0 && left-- > 0) at = text.indexOf(words, at + 1);
      if (at < 0) continue;
      for (const node of nodes) {
        if (at >= node.data.length) { at -= node.data.length; continue; }
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + 1);
        let zoom = 1;
        for (let el: Element | null = surface; el; el = el.parentElement) zoom *= parseFloat(getComputedStyle(el).zoom) || 1;
        return range.getClientRects()[0].top * (unzoomed ? zoom : 1);
      }
    }
    return NaN; // not on the page (yet)
  }, { words, nth });
const boxTop = async (item: Locator) => (await item.boundingBox())!.y;
/** The card is level with its words: read together until both have settled. */
const expectLevel = (page: Page, item: Locator, words: string, nth = 0) =>
  expect.poll(async () => Math.abs((await boxTop(item)) - (await wordsTop(page, words, nth))), { message: `card level with "${words}"` }).toBeLessThanOrEqual(2);

/** Every box of the column that stands alone: the two fixed controls and each card. Two that share a pixel are named. */
const overlaps = (page: Page) =>
  page.evaluate(() => {
    const boxes = [...document.querySelectorAll(".comment-layer > article, .comment-layer > .stack > *")].map((el) => ({ name: el.getAttribute("aria-label") ?? el.textContent!.slice(0, 30), r: el.getBoundingClientRect() }));
    return boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 0.5).map((b) => `${a.name} / ${b.name}`));
  });
/** The item is wholly inside the visible pane. */
const expectInPane = (page: Page, item: Locator) =>
  expect.poll(async () => {
    const box = await item.boundingBox();
    const pane = (await page.locator(".writer-scroll").first().boundingBox())!;
    return box && box.y >= pane.y && box.y + box.height <= pane.y + pane.height ? "in the pane" : `${JSON.stringify(box)} in ${JSON.stringify(pane)}`;
  }).toBe("in the pane");
const scrollTo = (page: Page, top: number) => page.locator(".writer-scroll").first().evaluate((el, y) => void (el.scrollTop = y), top);
const pageHeight = (page: Page) => page.locator(".page-sheet").nth(1).evaluate((el) => el.getBoundingClientRect().top - document.querySelector(".page-sheet")!.getBoundingClientRect().top);

test("each card is level with its words in Page view, Continuous and at 75, 100 and 150", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  const on = [0, 3, 6];
  const ids = await seedLong(page, { paragraphs: 40, on });
  await call(page, "setOn", true);
  for (const paged of [true, false]) {
    await setPageView(page, paged);
    for (const zoom of [75, 100, 150]) {
      await setZoom(page, zoom);
      expect((await store(page)).cardsMode).toBe("wide");
      await expect(cards(page)).toHaveCount(3);
      for (const [i, n] of on.entries()) await expectLevel(page, card(page, ids[i]), `Mark ${n} `);
      expect(await overlaps(page)).toEqual([]);
      const { scrolls, sideways } = await page.locator(".writer-scroll").first().evaluate((el) => ({ scrolls: el.scrollHeight, sideways: el.scrollWidth - el.clientWidth }));
      expect(sideways).toBe(0);
      expect(scrolls).toBeGreaterThan(0);
    }
  }
});

test("the column takes nothing from the page: with the view off or on the scroller is as tall as before", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await seedLong(page, { paragraphs: 40, on: [0, 3] });
  await settle(page);
  const tall = () => page.locator(".writer-scroll").first().evaluate((el) => el.scrollHeight);
  const before = await tall();
  await expect(layer(page)).toHaveCount(0);
  await call(page, "setOn", true);
  await expect(cards(page)).toHaveCount(2);
  expect(await tall()).toBe(before);
  await call(page, "setOn", false);
  await expect(layer(page)).toHaveCount(0);
  expect(await tall()).toBe(before);
});

test("the chosen card is level with its words and moves the others out of its way", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  const on = [0, 1, 2, 3, 4];
  const ids = await seedLong(page, { paragraphs: 12, words: 4, on }); // one line each: closer than the cards are tall
  await call(page, "setOn", true);
  await expect(cards(page)).toHaveCount(5);
  await expectLevel(page, card(page, ids[0]), "Mark 0 ");
  expect(await overlaps(page)).toEqual([]);
  for (const i of [3, 4]) {
    await card(page, ids[i]).click();
    await expect(card(page, ids[i])).toHaveAttribute("aria-current", "true");
    await expect(card(page, ids[i]).getByRole("button", { name: "Edit", exact: true })).toBeVisible();
    await expect(page.locator(".comment-layer").getByRole("button", { name: "Delete", exact: true })).toHaveCount(1);
    await settle(page);
    expect(await overlaps(page)).toEqual([]);
  }
  // The five cards need more room than there is above the fifth line: it stands as high as it can under the others.
  await expect(card(page, ids[4])).toHaveCSS("border-top-color", await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.color = "var(--text)";
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  }));
});

test("a chosen card among close ones is level with its words", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  const on = [20, 21, 22, 23, 24];
  const ids = await seedLong(page, { paragraphs: 30, words: 4, on });
  await call(page, "setOn", true);
  await expect(cards(page)).toHaveCount(5);
  await expectLevel(page, card(page, ids[0]), "Mark 20 ");
  expect((await boxTop(card(page, ids[4]))) - (await wordsTop(page, "Mark 24 "))).toBeGreaterThan(20); // pushed down
  await card(page, ids[4]).click();
  await expectLevel(page, card(page, ids[4]), "Mark 24 ");
  await settle(page);
  expect(await overlaps(page)).toEqual([]);
});

test("typing: a card follows its words, and is where they are in the same frame", async ({ page }) => {
  const ids = await open(page, ["attached"]);
  await expectLevel(page, card(page, ids.attached), "attached words");
  const before = await boxTop(card(page, ids.attached));
  await caretBefore(page, "The attached");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expectLevel(page, card(page, ids.attached), "attached words");
  expect(await boxTop(card(page, ids.attached))).toBeGreaterThan(before + 20);
});

test("a tick takes the card away and lowers the count; Show resolved brings every one back", async ({ page }) => {
  const ids = await open(page, ["attached", "ticked"]);
  await expect(cards(page)).toHaveCount(1);
  await expect(resolvedTick(page)).toBeVisible();
  await expect(layer(page)).toContainText("Show resolved (1)");
  await card(page, ids.attached).click();
  await card(page, ids.attached).getByRole("checkbox", { name: "Mark as done" }).click();
  await expect(cards(page)).toHaveCount(0);
  expect((await store(page)).selectedId).toBeNull();
  // Every comment is ticked now: the control is still there.
  await expect(layer(page)).toContainText("Show resolved (2)");
  await resolvedTick(page).click();
  await expect(cards(page)).toHaveCount(2);
  await expect(card(page, ids.attached).getByRole("checkbox", { name: "Mark as done" })).toBeChecked();
  await card(page, ids.attached).getByRole("checkbox", { name: "Mark as done" }).click();
  await expect(layer(page)).toContainText("Show resolved (1)");
  await expect.poll(async () => (await saved(page)).find((a) => a.id === ids.attached)?.resolved).toBe(false);
});

test("scrolling five pages draws the cards there and measures nothing", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  const on = [0, 45, 50, 55, 99];
  const ids = await seedLong(page, { paragraphs: 100, on });
  await call(page, "setOn", true);
  await expect(card(page, ids[0])).toBeVisible();
  await settle(page);
  expect(await page.locator(".page-sheet").count()).toBeGreaterThanOrEqual(10);
  const passes = await measures(page);
  expect(passes).toBeGreaterThan(0);
  await expect(card(page, ids[2])).toHaveCount(0);
  const deep = await page.locator(".writer-scroll").first().evaluate((el) => el.scrollHeight / 2);
  expect(deep).toBeGreaterThan(5 * (await pageHeight(page)));
  for (let y = 0; y < deep; y += 700) {
    await scrollTo(page, y);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
  }
  await expect(card(page, ids[2])).toHaveCount(1);
  await expect(card(page, ids[0])).toHaveCount(0);
  await expectLevel(page, card(page, ids[2]), "Mark 50 ");
  await settle(page);
  expect(await measures(page)).toBe(passes);
});

for (const [kind, line] of [["lost", "Its words were deleted"], ["section", "On the whole section"], ["ambiguous", "More than one passage matches"]] as const)
  test(`a chosen comment without a place (${kind}) has its card in the pane, five pages away and in another section`, async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 1440 });
    const [far] = await seedLong(page, { paragraphs: 100, on: [0, 60, 61, 62] });
    // Paragraph 0's comment becomes the one of this kind.
    const quote = await page.evaluate(({ id, kind }) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const project = JSON.parse(localStorage.getItem(key)!);
      const a = project.annotations.find((x: any) => x.id === id);
      if (kind === "section") { a.quote = ""; delete a.anchor; }
      else a.anchor = { ...a.anchor, status: kind === "lost" ? "detached" : "ambiguous", ...(kind === "lost" ? { lost: true, to: a.anchor.from } : {}) };
      localStorage.setItem(key, JSON.stringify(project));
      return a.quote as string;
    }, { id: far, kind });
    await page.reload();
    await expect(editorBox(page)).toBeVisible();
    await call(page, "setOn", true);
    await expect(card(page, far)).toContainText(quote ? `“${quote}”${line}` : line); // the words are gone from the page: the card has them
    await expect(card(page, far).getByRole("button")).toHaveCount(0);
    await settle(page);
    const five = 5.3 * (await pageHeight(page));
    await scrollTo(page, five);
    await expect(card(page, far)).toHaveCount(0);
    await call(page, "select", far);
    await expect(card(page, far)).toContainText(line);
    await expectInPane(page, card(page, far));
    await expect(card(page, far).getByRole("button", { name: "Attach to selection" })).toHaveCount(kind === "section" ? 0 : 1);
    await settle(page);
    expect(await overlaps(page)).toEqual([]);
    // Wherever the reader goes, no card is under it or over it, and it stays.
    for (const by of [0, 100, 230, 400, 900, 1300]) {
      await scrollTo(page, five + by);
      await settle(page);
      await expectInPane(page, card(page, far));
      expect(await overlaps(page), `scrolled by ${by}`).toEqual([]);
    }
    await section(page, 2).click();
    await expect(editorBox(page)).toContainText("The last section.");
    await expect(card(page, far)).toContainText(`${line} -- Section 1`);
    await expectInPane(page, card(page, far));
  });

for (const width of [2560, 1240])
  test(`the comments of two deleted sections are rows of one card, at ${width}`, async ({ page }) => {
    const ids = await open(page, ["attached", "deleted"], { width });
    if (width === 1240) {
      await setZoom(page, 75);
      await expect.poll(async () => (await store(page)).cardsMode).toBe("slim");
    } else expect((await store(page)).cardsMode).toBe("wide");
    const fold = layer(page).getByRole("button", { name: "From deleted sections (2)" });
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await expect(cards(page)).toHaveCount(1);
    await fold.click();
    await expect(page.locator(".comment-row")).toHaveCount(2);
    await expect(row(page, ids.deleted)).toContainText("words of deleted");
    await expect(row(page, ids.deleted2)).toContainText("words of deleted2");
    await expect(cards(page)).toHaveCount(1);
    await settle(page);
    expect(await overlaps(page)).toEqual([]);
    // Edit.
    await row(page, ids.deleted2).click();
    await expect(row(page, ids.deleted2)).toHaveAttribute("aria-current", "true");
    await row(page, ids.deleted2).getByRole("button", { name: "Edit", exact: true }).click();
    await expect(draftBox(page)).toBeFocused();
    await page.keyboard.type(" Twice.");
    await page.keyboard.press("Enter");
    await expect(row(page, ids.deleted2)).toContainText("Comment deleted2. Twice.");
    // Tick.
    await row(page, ids.deleted2).getByRole("checkbox", { name: "Mark as done" }).click();
    await expect(layer(page).getByRole("button", { name: "From deleted sections (1)" })).toBeVisible();
    await expect(row(page, ids.deleted2)).toHaveCount(0);
    // Delete.
    await row(page, ids.deleted).click();
    await row(page, ids.deleted).getByRole("button", { name: "Delete", exact: true }).click();
    await expect(layer(page).getByRole("button", { name: /^From deleted sections/ })).toHaveCount(0);
    await expect.poll(async () => (await saved(page)).map((a) => a.id).sort()).toEqual([ids.attached, ids.deleted2].sort());
  });

test("a comment of a deleted section is attached to words of a section that is there", async ({ page }) => {
  const ids = await open(page, ["deleted"]);
  await layer(page).getByRole("button", { name: "From deleted sections (2)" }).click();
  await row(page, ids.deleted).click();
  const attach = row(page, ids.deleted).getByRole("button", { name: "Attach to selection" });
  await expect(attach).toBeDisabled();
  await selectWords(page, "attached words");
  await attach.click();
  await expect(card(page, ids.deleted)).toBeVisible();
  // Folded, so there is room for the card beside the first line.
  await layer(page).getByRole("button", { name: "From deleted sections (1)" }).click();
  await expectLevel(page, card(page, ids.deleted), "attached words");
});

test("Attach to selection: the second of two identical quotes is saved as the second place", async ({ page }) => {
  const ids = await open(page, ["ambiguous"]);
  await call(page, "select", ids.ambiguous);
  const attach = card(page, ids.ambiguous).getByRole("button", { name: "Attach to selection" });
  await expect(attach).toBeDisabled();
  const place = () => editorBox(page).evaluate((el: any) => el.editor.state.selection.from as number);
  await selectWords(page, "mirror words", 1);
  const second = await place();
  await attach.click();
  await expect.poll(async () => (await saved(page))[0].anchor).toMatchObject({ from: second, to: second + "mirror words".length, status: "attached" });
  await expect(card(page, ids.ambiguous)).not.toContainText("More than one passage matches");
  await page.reload();
  await expect(editorBox(page)).toBeVisible();
  await call(page, "setOn", true);
  await expect(page.locator(`.comment-hl[data-comment-id="${ids.ambiguous}"]`)).toHaveText("mirror words");
  expect((await saved(page))[0].anchor.from).toBe(second);
});

test("a comment shortened and then attached elsewhere does not go back when the letters are typed at the old spot", async ({ page }) => {
  const ids = await open(page, ["attached"]);
  const at = async () => (await saved(page))[0];
  await selectWords(page, "attached words");
  await page.keyboard.press("ArrowRight");
  await editorCaughtUp(editorBox(page));
  for (let i = 0; i < " words".length; i++) await page.keyboard.press("Backspace");
  await expect.poll(async () => (await at()).quote).toBe("attached");
  // All of it goes, so its place and words are remembered.
  for (let i = 0; i < "attached".length; i++) await page.keyboard.press("Backspace");
  await expect.poll(async () => (await at()).anchor.lost).toBe(true);
  await call(page, "select", ids.attached);
  await selectWords(page, "the rest");
  await card(page, ids.attached).getByRole("button", { name: "Attach to selection" }).click();
  await expect.poll(async () => (await at()).quote).toBe("the rest");
  await selectWords(page, "stand here");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await editorCaughtUp(editorBox(page));
  await page.keyboard.type("attached words");
  await expect(editorBox(page)).toContainText("The attached words");
  await expect.poll(() => page.locator(".save-status.saved").count()).toBe(1);
  expect((await at()).quote).toBe("the rest");
  await expect(page.locator(`.comment-hl[data-comment-id="${ids.attached}"]`)).toHaveText("the rest");
});

// Only this case needs `forget`: the words it is attached to are a part of the remembered ones.
test("a comment attached to a part of its old words stays on that part when the rest is typed", async ({ page }) => {
  const ids = await open(page, ["attached"]);
  const at = async () => (await saved(page))[0];
  await selectWords(page, "attached words");
  await page.keyboard.press("Backspace");
  await expect.poll(async () => (await at()).anchor.lost).toBe(true);
  await page.keyboard.type("atta");
  await expect(editorBox(page)).toContainText("The atta stand");
  await call(page, "select", ids.attached);
  await selectWords(page, "atta");
  await card(page, ids.attached).getByRole("button", { name: "Attach to selection" }).click();
  await expect.poll(async () => (await at()).quote).toBe("atta");
  await selectWords(page, "atta");
  await page.keyboard.press("ArrowRight");
  await editorCaughtUp(editorBox(page));
  await page.keyboard.type("ched words");
  await expect(editorBox(page)).toContainText("The attached words stand");
  await expect.poll(() => page.locator(".save-status.saved").count()).toBe(1);
  expect((await at()).quote).toBe("atta");
  await expect(page.locator(`.comment-hl[data-comment-id="${ids.attached}"]`)).toHaveText("atta");
});

test("Edit: Enter saves, Shift+Enter is a new line, Escape gives the old text back, a scroll loses nothing", async ({ page }) => {
  const ids = await open(page, ["attached"]);
  const mine = card(page, ids.attached);
  await mine.focus();
  await page.keyboard.press("Enter");
  await expect(mine).toHaveAttribute("aria-current", "true");
  for (let i = 0; i < 2; i++) await page.keyboard.press(TAB); // the tick, then Edit
  await expect(mine.getByRole("button", { name: "Edit", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(draftBox(page)).toBeFocused();
  await page.keyboard.type(" More.");
  await page.keyboard.press("Escape");
  await expect(mine).toContainText("Comment attached.");
  await expect(mine).toBeFocused();
  await mine.getByRole("button", { name: "Edit", exact: true }).click();
  await page.keyboard.type(" One");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("two.");
  await page.setViewportSize({ width: 1000, height: 1440 });
  // One card at a time (C12): the chosen one, with what is typed in it.
  await expect(cards(page)).toHaveCount(0);
  await expect(draftBox(page)).toHaveValue("Comment attached. One\ntwo.");
  await page.setViewportSize({ width: 2560, height: 1440 });
  await expect(cards(page)).toHaveCount(1); // the column is back: the box focused next is the one that stays
  await expect(draftBox(page)).toHaveValue("Comment attached. One\ntwo.");
  await draftBox(page).focus();
  await page.keyboard.press("Enter");
  await expect(draftBox(page)).toHaveCount(0);
  await expect.poll(async () => (await saved(page))[0].text).toBe("Comment attached. One\ntwo.");
});

test("Delete, then the notice's Undo brings the comment back; after another change the notice is gone", async ({ page }) => {
  const ids = await open(page, ["attached", "section"]);
  const undo = page.locator(".notice, [role=status]").getByRole("button", { name: "Undo", exact: true });
  await card(page, ids.attached).click();
  await card(page, ids.attached).getByRole("button", { name: "Delete", exact: true }).click();
  await expect(card(page, ids.attached)).toHaveCount(0);
  await expect(page.getByText("Comment deleted.", { exact: true })).toBeVisible();
  await undo.click();
  await expect(card(page, ids.attached)).toBeVisible();
  await expect(card(page, ids.attached)).not.toContainText("Its words were deleted");
  await expect(undo).toHaveCount(0);
  await card(page, ids.attached).click();
  await card(page, ids.attached).getByRole("button", { name: "Delete", exact: true }).click();
  await expect(undo).toHaveCount(1);
  await card(page, ids.section).getByRole("checkbox", { name: "Mark as done" }).click();
  await expect(undo).toHaveCount(0);
  await expect.poll(async () => (await saved(page)).map((a) => [a.id, a.resolved])).toEqual([[ids.section, true]]);
});

test("many comments on one line: nothing overlaps, and the end of the scroll shows the whole last card", async ({ page }) => {
  const ids = await open(page, ["ticked", "deleted"], { many: 30 });
  await section(page, 2).click();
  await expect(editorBox(page)).toContainText(MANY_WORDS);
  await layer(page).getByRole("button", { name: "From deleted sections (2)" }).click();
  await expect(resolvedTick(page)).toBeVisible();
  await settle(page);
  expect(await overlaps(page)).toEqual([]);
  await scrollTo(page, 1e6);
  await expect(card(page, ids.many[29])).toHaveCount(1);
  await settle(page);
  await expectInPane(page, card(page, ids.many[29]));
  expect(await overlaps(page)).toEqual([]);
});

test("the region and the cards have names, and Tab goes from the page to them in order", async ({ page }) => {
  const ids = await open(page, ["attached", "section"]);
  const region = page.getByRole("complementary", { name: "Comments" });
  await expect(region.getByRole("article", { name: "Comment on “attached words”" })).toBeVisible();
  await expect(region.getByRole("article", { name: "Comment on the whole section" })).toBeVisible();
  await card(page, ids.attached).focus();
  await page.keyboard.press(TAB);
  await expect(card(page, ids.attached).getByRole("checkbox", { name: "Mark as done" })).toBeFocused();
  // Ticked by key it goes, and the keyboard goes to the next card.
  await page.keyboard.press("Space");
  await expect(card(page, ids.attached)).toHaveCount(0);
  await expect(card(page, ids.section)).toBeFocused();
});

test("Attach to selection works in a section that ends in a list", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const [entryId] = await seedSections(page, {
    count: 1,
    // The editor adds an empty paragraph after the list, which is not saved until the next edit.
    blocks: () => [p("The attached words stand here."), { type: "bulletList", content: [{ type: "listItem", content: [p("The end.")] }] }],
  });
  await page.evaluate((entryId) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    project.annotations = [{ id: "00000000-0000-4000-a000-000000000001", entryId, quote: "gone", text: "Lost.", resolved: false, createdAt: "2026-12-16T00:00:00.000Z", kind: "comment",
      anchor: { version: 1, from: 5, to: 5, entryRevision: 0, status: "detached", lost: true, prefix: "", suffix: "" } }];
    localStorage.setItem(key, JSON.stringify(project));
  }, entryId);
  await page.reload();
  await expect(editorBox(page)).toBeVisible();
  await showComments(page);
  const lost = card(page, "00000000-0000-4000-a000-000000000001");
  await lost.click();
  await selectWords(page, "attached words");
  await lost.getByRole("button", { name: "Attach to selection" }).click();
  await expect.poll(async () => (await saved(page))[0].quote).toBe("attached words");
});

// ---- Nothing typed is lost, and the keyboard and the card stay where the writer is -------------------------------

const edit = async (page: Page, item: Locator, more: string) => {
  await item.click();
  await item.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(item.getByRole("textbox", { name: "Comment", exact: true })).toBeFocused();
  if (more) await page.keyboard.type(more);
};
const textOf = async (page: Page, id: string) => (await saved(page)).find((a) => a.id === id)?.text;
const undoInNotice = (page: Page) => page.locator(".notice, [role=status]").getByRole("button", { name: "Undo", exact: true });
async function focusModeFromPalette(page: Page) {
  await page.keyboard.press("Meta+Shift+p");
  await page.getByRole("combobox", { name: "Search commands" }).fill("Focus mode");
  await expect(page.getByRole("option", { name: /^Focus mode/ }).first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Command palette" })).toHaveCount(0);
}

test("ticked while its text is being changed, a card stays with what is typed until that is saved", async ({ page }) => {
  const ids = await open(page, ["attached"]);
  const mine = card(page, ids.attached);
  await edit(page, mine, " More.");
  await mine.getByRole("checkbox", { name: "Mark as done" }).click();
  await expect.poll(async () => (await saved(page))[0].resolved).toBe(true);
  await expect(draftBox(page)).toHaveValue("Comment attached. More.");
  await draftBox(page).focus();
  await page.keyboard.press("Enter");
  await expect(mine).toHaveCount(0);
  await expect.poll(() => textOf(page, ids.attached)).toBe("Comment attached. More.");
  await expect(editorBox(page)).toBeFocused();
});

test("the last card deleted by key: the keyboard is in the text, and the comment does not come back chosen", async ({ page }) => {
  const ids = await open(page, ["attached"]);
  await card(page, ids.attached).focus();
  await page.keyboard.press("Enter");
  for (let i = 0; i < 3; i++) await page.keyboard.press(TAB); // the tick, Edit, Delete
  await expect(card(page, ids.attached).getByRole("button", { name: "Delete", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(cards(page)).toHaveCount(0);
  await expect(editorBox(page)).toBeFocused();
  expect((await store(page)).selectedId).toBeNull();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(card(page, ids.attached)).toHaveCount(1);
  await expect(card(page, ids.attached)).not.toHaveAttribute("aria-current");
  // The same when the comment view is turned off with the keyboard on a card.
  await card(page, ids.attached).focus();
  await call(page, "setOn", false);
  await expect(editorBox(page)).toBeFocused();
});

for (const how of ["the notice's Undo", "Cmd+Z after another section"])
  test(`a deleted comment comes back on its words though the section was written in since: ${how}`, async ({ page }) => {
    const ids = await open(page, ["attached"]);
    await card(page, ids.attached).click();
    await card(page, ids.attached).getByRole("button", { name: "Delete", exact: true }).click();
    await caretBefore(page, "attached words");
    await page.keyboard.type("so ");
    await expect(editorBox(page)).toContainText("The so attached words");
    await expect.poll(() => page.locator(".save-status.saved").count()).toBe(1);
    if (how.startsWith("Cmd")) {
      await section(page, 2).click();
      await expect(editorBox(page)).toContainText("Another section");
      await section(page, 1).click();
      await expect(editorBox(page)).toContainText("The so attached words");
      await editorBox(page).focus();
      await page.keyboard.press("ControlOrMeta+z");
    } else await undoInNotice(page).click();
    await expect(card(page, ids.attached)).toHaveCount(1);
    await expect(page.locator(".comment-hl")).toHaveText("attached words");
    await expect(card(page, ids.attached)).not.toContainText("Its words were deleted");
    await expect(editorBox(page)).toContainText("The so attached words");
  });

test("a comment deleted after its words lost letters has all of its words again when both are undone", async ({ page }) => {
  const ids = await open(page, ["attached"]);
  await selectWords(page, "attached words");
  await page.keyboard.press("ArrowRight");
  await editorCaughtUp(editorBox(page));
  for (let i = 0; i < " words".length; i++) await page.keyboard.press("Backspace");
  await expect(page.locator(".comment-hl")).toHaveText("attached");
  await card(page, ids.attached).click();
  await card(page, ids.attached).getByRole("button", { name: "Delete", exact: true }).click();
  await editorBox(page).focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(card(page, ids.attached)).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editorBox(page)).toContainText("The attached words stand");
  await expect(page.locator(".comment-hl")).toHaveText("attached words");
});

test("Edit opened and nothing typed: the box follows an Undo of the comment's text", async ({ page }) => {
  const ids = await open(page, ["attached"]);
  await edit(page, card(page, ids.attached), " Second.");
  await page.keyboard.press("Enter");
  await expect.poll(() => textOf(page, ids.attached)).toBe("Comment attached. Second.");
  await edit(page, card(page, ids.attached), "");
  await expect(draftBox(page)).toHaveValue("Comment attached. Second.");
  await editorBox(page).focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(draftBox(page)).toHaveValue("Comment attached.");
  await draftBox(page).focus();
  await page.keyboard.press("Enter"); // nothing typed, nothing changed
  await expect(draftBox(page)).toHaveCount(0);
  await expect(card(page, ids.attached)).toContainText("Comment attached.");
  await expect.poll(() => textOf(page, ids.attached)).toBe("Comment attached.");
});

test("what is typed in a card waits while another project is on screen", async ({ page }) => {
  const ids = await open(page, ["attached"]);
  await edit(page, card(page, ids.attached), " More.");
  await beginDraft(page, "the rest");
  await page.keyboard.type("A new one.");
  const tab = page.locator(".project-tab > button:first-child").first();
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Other");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.locator(".project-tab")).toHaveCount(2);
  await expect(editorBox(page)).not.toContainText("attached words");
  await expect(cards(page)).toHaveCount(0);
  await tab.click();
  await expect(editorBox(page)).toContainText("attached words");
  await expect(draftBox(page)).toHaveCount(2);
  await expect(draftBox(page).nth(0)).toHaveValue("Comment attached. More.");
  await expect(draftBox(page).nth(1)).toHaveValue("A new one.");
});

test("Focus mode: the cards go with their highlights; one being edited and the draft stay until they are saved or cancelled", async ({ page }) => {
  const ids = await open(page, ["attached", "section", "ticked", "deleted"]);
  await edit(page, card(page, ids.attached), " More.");
  await beginDraft(page, "the rest");
  await page.keyboard.type("A new one.");
  await expect(cards(page)).toHaveCount(3);
  await focusModeFromPalette(page);
  // The words of the comment being written stay marked (C13).
  await expect(page.locator(".comment-hl:not(.comment-hl-draft)")).toHaveCount(0);
  await expect(cards(page)).toHaveCount(2);
  await expect(resolvedTick(page)).toHaveCount(0);
  await expect(layer(page)).not.toContainText("From deleted sections");
  await expect(draftBox(page).nth(0)).toHaveValue("Comment attached. More.");
  await draftBox(page).nth(0).focus();
  await page.keyboard.press("Escape");
  await expect(card(page, ids.attached)).toHaveCount(0);
  await draftBox(page).focus();
  await page.keyboard.press("Enter");
  await expect(cards(page)).toHaveCount(0);
  await expect(editorBox(page)).toBeFocused();
  await expect.poll(async () => (await saved(page)).some((a) => a.text === "A new one.")).toBe(true);
  // Off again: all of them are back.
  await focusModeFromPalette(page);
  await expect(cards(page)).toHaveCount(3);
  await expect(resolvedTick(page)).toBeVisible();
  // With the keyboard on a card that goes, it is in the text.
  await card(page, ids.section).focus();
  await focusModeFromPalette(page);
  await expect(cards(page)).toHaveCount(0);
  await expect(editorBox(page)).toBeFocused();
});

test("the last of thirty comments on one line, chosen: its card is in the pane, level with its words", async ({ page }) => {
  const ids = await open(page, [], { many: 30 });
  await section(page, 2).click();
  await expect(cards(page).first()).toBeVisible();
  await call(page, "select", ids.many[29]);
  await expectLevel(page, card(page, ids.many[29]), MANY_WORDS);
  await expectInPane(page, card(page, ids.many[29]));
  await settle(page);
  expect(await overlaps(page)).toEqual([]);
});

test("a chosen comment on the whole section, longer than the pane, has its buttons in the pane and the page keeps its end", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const [id] = await seedLong(page, { paragraphs: 30, on: [0] });
  await page.evaluate((id) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const a = project.annotations.find((x: any) => x.id === id);
    delete a.anchor;
    Object.assign(a, { quote: "", text: Array.from({ length: 60 }, (_, i) => `Line ${i} of a long comment.`).join("\n") });
    localStorage.setItem(key, JSON.stringify(project));
  }, id);
  await page.reload();
  await expect(editorBox(page)).toBeVisible();
  await settle(page);
  const tall = () => page.locator(".writer-scroll").first().evaluate((el) => el.scrollHeight);
  const before = await tall();
  await call(page, "setOn", true);
  await call(page, "select", id);
  await scrollTo(page, 1500);
  await expectInPane(page, card(page, id));
  const remove = card(page, id).getByRole("button", { name: "Delete", exact: true });
  await remove.scrollIntoViewIfNeeded();
  await expectInPane(page, remove);
  for (let i = 0; i < 3; i++) {
    await scrollTo(page, 1e6);
    await settle(page);
  }
  expect(await tall()).toBe(before);
});

test("a card with the keyboard on it keeps it when the page is scrolled far away", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const ids = await seedLong(page, { paragraphs: 60, on: [0, 50] });
  await call(page, "setOn", true);
  await card(page, ids[0]).focus();
  await scrollTo(page, 5000);
  await expect(card(page, ids[1])).toHaveCount(0);
  await settle(page);
  await expect(card(page, ids[0])).toBeFocused();
  await page.keyboard.press("Enter");
  expect((await store(page)).selectedId).toBe(ids[0]);
});

for (const width of [2560, 1135]) test(`attached to words that were scrolled away, the page comes back to them and the card (${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await seedLong(page, { paragraphs: 60, on: [1] });
  const id = "00000000-0000-4000-b000-000000000091";
  await page.evaluate((id) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const anchor = { version: 1, from: 1, to: 1, entryRevision: 0, prefix: "", suffix: "", status: "detached", lost: true };
    project.annotations = [{ ...project.annotations[0], id, quote: "lost words", text: "Lost.", anchor }];
    localStorage.setItem(key, JSON.stringify(project));
  }, id);
  await page.reload();
  await expect(editorBox(page)).toBeVisible();
  await call(page, "setOn", true);
  await call(page, "select", id);
  await selectWords(page, "Mark 1");
  await scrollTo(page, 1e6);
  const lost = page.locator(`.comment-layer article[data-comment="${id}"]:not(.comment-measure *)`);
  await lost.getByRole("button", { name: "Attach to selection" }).click();
  await expect.poll(async () => (await saved(page))[0].quote).toBe("Mark 1");
  await expect(lost).not.toContainText("Its words were deleted");
  await expectInPane(page, lost);
});

test("Attach to selection is off with only a picture selected", async ({ page }) => {
  const ids = await open(page, ["lost"]);
  await call(page, "select", ids.lost);
  const attach = card(page, ids.lost).getByRole("button", { name: "Attach to selection" });
  await selectWords(page, "attached words");
  await expect(attach).toBeEnabled();
  await editorBox(page).evaluate((el: any) => {
    const { editor } = el;
    editor.commands.insertContentAt(editor.state.doc.content.size, { type: "image", attrs: { assetId: "a".repeat(64), alt: "" } });
    editor.state.doc.descendants((n: any, at: number) => { if (n.type.name === "image") editor.commands.setNodeSelection(at); });
  });
  await expect(attach).toBeDisabled();
});

// ---- The card's colours ------------------------------------------------------------------------------------------

const colours = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const paint = (colour: string) => {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = colour;
      canvas.fillRect(0, 0, 1, 1);
      return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const lum = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const card = document.querySelector(".comment-layer > article.is-chosen")!;
    const back = paint(getComputedStyle(card).backgroundColor);
    const out: Record<string, { rgb: number[]; ratio: number }> = { back: { rgb: back, ratio: 21 } };
    for (const [name, selector] of [["text", ".comment-text"], ["date", ".comment-date"], ["quiet", ".settings-text-action:not(:disabled)"], ["delete", ".text-danger"]]) {
      const rgb = paint(getComputedStyle(card.querySelector(selector)!).color);
      const [hi, lo] = [lum(back), lum(rgb)].sort((a, b) => b - a);
      out[name] = { rgb, ratio: (hi + 0.05) / (lo + 0.05) };
    }
    return out;
  });
async function coloured(page: Page, scheme: "light" | "dark", settings: Record<string, unknown>, appearance: Record<string, unknown> = {}) {
  await page.emulateMedia({ colorScheme: scheme });
  await page.addInitScript(([s, a]) => {
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...s }));
    localStorage.setItem("folio.workspace.appearance", JSON.stringify(a));
  }, [settings, appearance] as const);
  const ids = await open(page, ["attached"]);
  await call(page, "select", ids.attached);
  await expect(card(page, ids.attached).getByRole("button", { name: "Edit", exact: true })).toBeVisible();
  return colours(page);
}
const MODES: [string, "light" | "dark", Record<string, unknown>, Record<string, unknown>][] = [
  ["light", "light", {}, {}],
  ["dark from the Mac", "dark", {}, {}],
  ["Dark chosen", "light", {}, { theme: "dark" }],
  ["Color light", "light", {}, { palette: "color" }],
  ["Color dark", "dark", {}, { palette: "color" }],
  ...["paper", "sepia", "night", "high-contrast"].flatMap((look) => (["light", "dark"] as const).map((scheme) =>
    [`${look} ${scheme}`, scheme, { "look.id": look }, {}] as (typeof MODES)[number])),
];
for (const [name, scheme, settings, appearance] of MODES)
  test(`the card's text reads at 4.5 to 1: ${name}`, async ({ page }) => {
    const found = await coloured(page, scheme, settings, appearance);
    console.log(`card ${name}: ` + Object.entries(found).map(([k, v]) => `${k} ${v.ratio.toFixed(2)}`).join(", "));
    for (const [what, { ratio }] of Object.entries(found)) expect(ratio, what).toBeGreaterThanOrEqual(4.5);
  });
for (const [name, scheme, settings] of [
  ["a white page in dark mode", "dark", { "page.whiteInDark": true }],
  ["a page colour in light", "light", { "page.colour": "#203040" }],
  ["a page colour in dark", "dark", { "page.colour": "#f4e8d0" }],
] as const)
  test(`${name} does not change the card`, async ({ page, context }) => {
    const other = await context.newPage();
    const plain = await coloured(other, scheme, {});
    // Not the settings: the Blank these specs start from is saved in them.
    await other.evaluate(() => Object.keys(localStorage).forEach((k) => k !== "folio.workspace.settings" && localStorage.removeItem(k)));
    await other.close();
    const found = await coloured(page, scheme, settings);
    expect(found).toEqual(plain);
  });

// ---- The draft --------------------------------------------------------------------------------------------------

test("a draft: its card takes the keyboard, follows its words, and Enter saves it on them", async ({ page }) => {
  await open(page, []);
  await beginDraft(page, "attached words");
  await expect(draftBox(page)).toBeFocused();
  await expectLevel(page, cards(page), "attached words");
  await page.keyboard.type("Check this.");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("Twice.");
  const before = await boxTop(cards(page));
  await caretBefore(page, "The attached");
  await page.keyboard.type("Again. ");
  await page.keyboard.press("Enter");
  await expectLevel(page, cards(page), "attached words");
  expect(await boxTop(cards(page))).toBeGreaterThan(before + 10);
  // Clicking away did nothing to it.
  await expect(draftBox(page)).toHaveValue("Check this.\nTwice.");
  await expect(layer(page)).not.toContainText("Its words are gone");
  await draftBox(page).focus();
  await page.keyboard.press("Enter");
  await expect(draftBox(page)).toHaveCount(0);
  await expect(page.locator(".comment-hl")).toHaveText("attached words");
  await expect(cards(page)).toHaveCount(1);
  await expectLevel(page, cards(page), "attached words");
  expect((await store(page)).draft).toBeNull();
  await expect.poll(async () => (await saved(page)).map((a) => [a.quote, a.text])).toEqual([["attached words", "Check this.\nTwice."]]);
  await expect(editorBox(page)).toBeFocused();
});

test("a draft under many cards is in the pane, with its Save", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedLong(page, { paragraphs: 30, words: 4, on: Array.from({ length: 12 }, (_, i) => i) }); // more than the pane holds
  await call(page, "setOn", true);
  await expectLevel(page, cards(page).first(), "Mark 0 ");
  await scrollTo(page, 0);
  await beginDraft(page, "Mark 13");
  await expectInPane(page, page.locator(".comment-layer > article", { has: page.getByRole("button", { name: "Save", exact: true }) }));
});

test("a draft: Escape drops it and gives the keyboard back; an empty one cannot be saved", async ({ page }) => {
  await open(page, []);
  await beginDraft(page, "attached words");
  await expect(draftBox(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(draftBox(page)).toHaveCount(1);
  await expect(layer(page).getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(draftBox(page)).toHaveCount(0);
  await expect(editorBox(page)).toBeFocused();
  expect((await store(page)).draft).toBeNull();
  expect(await saved(page)).toEqual([]);
});

test("a draft stays with its section: not in another one that holds the same words at the same place, and back with its text", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.addInitScript(() => ((window as any).__COMMENT_VIEW_TEST__ = true));
  await seedSections(page, { count: 2, blocks: () => [{ type: "paragraph", content: [{ type: "text", text: "The attached words stand here." }] }] });
  await call(page, "setOn", true);
  await beginDraft(page, "attached words");
  await page.keyboard.type("Only here.");
  await section(page, 2).click();
  await expect(page.locator(".sidebar .entry-row[data-open]")).toContainText("Section 2");
  await settle(page);
  await expect(layer(page)).toHaveCount(1);
  await expect(cards(page)).toHaveCount(0);
  await section(page, 1).click();
  await expect(draftBox(page)).toHaveValue("Only here.");
  await expectLevel(page, cards(page), "attached words");
});

test("a draft in a split: one card, in the pane of its section", async ({ page }) => {
  await open(page, []);
  await section(page, 2).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  const left = page.locator('.split-pane[data-side="left"]');
  const right = page.locator('.split-pane[data-side="right"]');
  await beginDraft(page, "attached words", 0, left.locator(".writing-surface"));
  await expect(draftBox(page)).toHaveCount(1);
  await expect(left.getByRole("textbox", { name: "Comment", exact: true })).toBeFocused();
  await page.keyboard.type("In a split.");
  await right.locator(".writing-surface").click();
  await expect(right).toHaveAttribute("data-focused", "");
  await expect(draftBox(page)).toHaveCount(1);
  await expect(left.getByRole("textbox", { name: "Comment", exact: true })).toHaveValue("In a split.");
  // It stands inside its own pane.
  const pane = (await left.boundingBox())!;
  const box = (await left.locator(".comment-layer article").boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(pane.x);
  expect(box.x + box.width).toBeLessThanOrEqual(pane.x + pane.width);
  await left.getByRole("textbox", { name: "Comment", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await saved(page)).map((a) => a.text)).toEqual(["In a split."]);
});

test("a draft typed in a wide window keeps its text when the window is made narrower and wider", async ({ page }) => {
  await open(page, []);
  await beginDraft(page, "attached words");
  await page.keyboard.type("Wide.");
  await page.setViewportSize({ width: 1000, height: 900 });
  await expect.poll(async () => (await store(page)).cardsMode).toBe("single");
  await expect(draftBox(page)).toHaveValue("Wide.");
  await page.setViewportSize({ width: 2560, height: 1440 });
  await expect.poll(async () => (await store(page)).cardsMode).toBe("wide");
  await expect(draftBox(page)).toHaveValue("Wide.");
});

test("a draft whose words are deleted keeps its text; Undo, then Enter saves it on them", async ({ page }) => {
  await open(page, []);
  await beginDraft(page, "attached words");
  await page.keyboard.type("Keep me.");
  await selectWords(page, "attached words");
  await page.keyboard.press("Backspace");
  await draftBox(page).focus();
  await page.keyboard.press("Enter");
  await expect(layer(page)).toContainText("Its words are gone. Select words, then press Attach to selection.");
  await expect(draftBox(page)).toHaveValue("Keep me.");
  expect(await saved(page)).toEqual([]);
  await editorBox(page).focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editorBox(page)).toContainText("The attached words");
  await expect(layer(page)).not.toContainText("Its words are gone");
  await draftBox(page).focus();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await saved(page)).map((a) => [a.quote, a.text, a.anchor.status])).toEqual([["attached words", "Keep me.", "attached"]]);
  await expect(page.locator(".comment-hl")).toHaveText("attached words");
});

test("a draft whose words are deleted is attached to other words and saved on those", async ({ page }) => {
  await open(page, []);
  await beginDraft(page, "attached words");
  await page.keyboard.type("Elsewhere.");
  await selectWords(page, "attached words");
  await page.keyboard.press("Backspace");
  const attach = layer(page).getByRole("button", { name: "Attach to selection" });
  await expect(attach).toBeDisabled();
  await selectWords(page, "the rest");
  await attach.click();
  await expect(draftBox(page)).toBeFocused();
  await expectLevel(page, cards(page), "the rest");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await saved(page)).map((a) => [a.quote, a.text])).toEqual([["the rest", "Elsewhere."]]);
  await expect(page.locator(".comment-hl")).toHaveText("the rest");
});

test("a draft whose section is deleted stands at the top of the pane with its text, and can be attached", async ({ page }) => {
  await open(page, []);
  await beginDraft(page, "attached words");
  await page.keyboard.type("Orphan.");
  await page.locator(".sidebar .entry-row").filter({ hasText: "Section 1" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  const confirm = page.getByRole("dialog").getByRole("button", { name: /^Delete/ });
  if (await confirm.count()) await confirm.first().click();
  await expect(editorBox(page)).toContainText("Another section");
  await expect(draftBox(page)).toHaveValue("Orphan.");
  await expect(cards(page)).toContainText("Its section was deleted. Select words, then press Attach to selection.");
  await expectInPane(page, cards(page));
  await selectWords(page, MANY_WORDS);
  await layer(page).getByRole("button", { name: "Attach to selection" }).click();
  await expectLevel(page, cards(page), MANY_WORDS);
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await saved(page)).map((a) => [a.quote, a.text])).toEqual([[MANY_WORDS, "Orphan."]]);
});

// ---- Scroll through sections -----------------------------------------------------------------------------------

test("Scroll through sections: cards beside every section's words, also after a section was put away and came back", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const ids = await seedSections(page, {
    count: 32, // more than the sections kept alive at once (LIVE_CAP, 24)
    scroll: true,
    blocks: (i) => [p(`Words${i} stand here.`), ...Array.from({ length: 20 }, (_, n) => p(`Line ${n}.`))],
  });
  const comments = await putComments(page, ids.map((entryId, i) => ({ entryId, quote: `Words${i}`, text: `On section ${i + 1}.` })));
  const of = (i: number) => card(page, comments[i]);
  await call(page, "setOn", true);
  await expectLevel(page, of(0), "Words0 ");
  const last = page.locator(".section-slot").last();
  await last.scrollIntoViewIfNeeded();
  await last.locator(".writing-surface p").first().click();
  await expectLevel(page, of(31), "Words31 ");
  await expect(page.locator(".section-slot").first().locator(".writing-surface")).toHaveCount(0);
  expect(await overlaps(page)).toEqual([]);
  await page.locator(".section-slot").first().scrollIntoViewIfNeeded();
  await expectLevel(page, of(0), "Words0 ");
  // Typing in one section moves the cards of the ones under it.
  await caretBefore(page, "Words0", page.getByRole("textbox", { name: "Writing editor, Section 1", exact: true }));
  for (let i = 0; i < 3; i++) await page.keyboard.press("Enter");
  await expectLevel(page, of(0), "Words0 ");
  await expectLevel(page, of(1), "Words1 ");
});

test("beside a PDF or in a narrow pane no column is drawn; the view off draws nothing", async ({ page }) => {
  await open(page, ["attached", "ticked"], { width: 1000 });
  await expect.poll(async () => (await store(page)).cardsMode).toBe("single");
  await expect(layer(page)).toHaveCount(0);
  await page.setViewportSize({ width: 2560, height: 1440 });
  await expect(cards(page)).toHaveCount(1);
  await call(page, "setOn", false);
  await expect(layer(page)).toHaveCount(0);
});
