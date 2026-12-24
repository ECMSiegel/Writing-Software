import { expect, test, type Locator, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { seedComments } from "./helpers/commentFixtures";
import { putComments } from "./helpers/longComments";
import { seedSections } from "./helpers/sectionScroll";
import { showTuckedSidebar } from "./helpers/settings";
import { narrowFirstPane } from "./helpers/narrowPane";
import { inside } from "./look-surfaces/types";

// C12: one comment card at a time, where the column does not fit. Comments are chosen through the store's test handle
// (a click on a highlight is C13's joined spec).

const call = (page: Page, name: "setOn" | "select", value: unknown) =>
  page.evaluate(([n, v]) => (window as any).__commentView[n as string](v), [name, value] as const);
const store = (page: Page): Promise<{ cardsMode: string; selectedId: string | null }> => page.evaluate(() => (window as any).__commentView.get());
const single = async (page: Page) => expect.poll(async () => (await store(page)).cardsMode).toBe("single");

/** The one card that is open (a closing one is not). */
const popup = (page: Page) => page.locator(".comment-single-card:not([data-state=\"closing\"])");
const card = (page: Page) => popup(page).locator(".comment-card");
const box = (page: Page) => popup(page).getByRole("textbox", { name: "Comment", exact: true });
const editor = (page: Page) => page.locator(".writing-surface").first();
const saved = (page: Page): Promise<{ text: string; quote: string }[]> =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(key)!).annotations ?? [];
  });

const text = (t: string, textAlign?: string) => ({ type: "paragraph", attrs: textAlign ? { textAlign } : {}, content: [{ type: "text", text: t }] });

/** Words at the left edge, in the middle and at the right edge of the text column, each with a comment. */
async function seedPlaces(page: Page, extra = "Short.") {
  const [entryId] = await seedSections(page, {
    count: 2,
    blocks: (i) => (i === 0 ? [text("Leftmost words."), text("Midmost words.", "center"), text("Rightmost words.", "right"), text("Under them all.")] : [text("The last section.")]),
  });
  const ids = await putComments(page, ["Leftmost", "Midmost", "Rightmost"].map((quote) => ({ entryId, quote, text: extra })));
  return { left: ids[0], middle: ids[1], right: ids[2] };
}
const WORDS = { left: "Leftmost", middle: "Midmost", right: "Rightmost" } as const;

/** Section 2 beside section 1; then the window as narrow as asked, with Research open where `research` says so, and
 *  with `least` the first pane dragged to its least share (at 850 with Research it is then 114 px). */
async function split(page: Page, width: number, research = false, least = true) {
  await page.setViewportSize({ width: 2560, height: 900 });
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 2/ }).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  if (research) {
    await page.locator(".sidebar .group-title[data-row-id=\"research\"]").click();
    await expect(page.locator(".research-aside")).toBeVisible();
  }
  await page.setViewportSize({ width, height: 900 });
  await single(page);
  if (least) await narrowFirstPane(page);
}

/** The drawn box of `words` in the text. */
const wordsBox = (page: Page, words: string) =>
  page.evaluate((words) => {
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.cssText = "position:absolute;visibility:hidden;width:100px;height:1px;zoom:0.5";
    const unzoomed = probe.getBoundingClientRect().width > 75;
    probe.remove();
    for (const surface of document.querySelectorAll(".writing-surface")) {
      const walk = document.createTreeWalker(surface, NodeFilter.SHOW_TEXT);
      for (let node = walk.nextNode() as Text | null; node; node = walk.nextNode() as Text | null) {
        const at = node.data.indexOf(words);
        if (at < 0) continue;
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + words.length);
        let zoom = 1;
        for (let el: Element | null = surface; el; el = el.parentElement) zoom *= parseFloat(getComputedStyle(el).zoom) || 1;
        const k = unzoomed ? zoom : 1;
        const r = range.getBoundingClientRect();
        return { left: r.left * k, right: r.right * k, top: r.top * k, bottom: r.bottom * k };
      }
    }
    return { left: NaN, right: NaN, top: NaN, bottom: NaN };
  }, words);

/** The open card and the pane that holds it, once they stand still. */
async function places(page: Page, pane: Locator = page.locator(".writer-scroll").first()) {
  await expect(popup(page)).toHaveCount(1);
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  const at = (await popup(page).boundingBox())!;
  const p = (await pane.boundingBox())!;
  return { card: { left: at.x, right: at.x + at.width, top: at.y, bottom: at.y + at.height, width: at.width }, pane: { left: p.x, right: p.x + p.width, top: p.y, bottom: p.y + p.height } };
}
const expectInside = async (page: Page, pane?: Locator) =>
  expect.poll(async () => {
    const { card, pane: p } = await places(page, pane);
    return card.left >= p.left - 0.5 && card.right <= p.right + 0.5 && card.top >= p.top - 0.5 && card.bottom <= p.bottom + 0.5
      ? "inside" : `${JSON.stringify(card)} in ${JSON.stringify(p)}`;
  }, { message: "the card is inside its pane" }).toBe("inside");

async function open(page: Page, width = 1135) {
  await page.setViewportSize({ width, height: 900 });
  const ids = await seedComments(page);
  await call(page, "setOn", true);
  await single(page);
  return ids;
}

async function selectWords(page: Page, words: string, surface = editor(page)) {
  await surface.focus();
  await editorCaughtUp(surface);
  await surface.evaluate((el: any, words) => {
    let from = -1;
    el.editor.state.doc.descendants((n: any, pos: number) => {
      if (from < 0 && n.isText && n.text.includes(words)) from = pos + n.text.indexOf(words);
    });
    el.editor.commands.setTextSelection({ from, to: from + words.length });
  }, words);
  await editorCaughtUp(surface);
}

/** Begins a draft on words of section 1, as "Comment on selection" will (C11). */
async function beginDraft(page: Page, words: string) {
  await selectWords(page, words);
  await editor(page).evaluate((el: any) => {
    const { doc, selection } = el.editor.state;
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const entry = project.entries.find((e: any) => e.title === "Section 1");
    const { from, to } = selection;
    const between = (a: number, b: number) => doc.textBetween(Math.max(0, a), Math.min(b, doc.content.size), "\n");
    (window as any).__commentView.beginDraft({
      projectId: project.id, entryId: entry.id, quote: between(from, to),
      anchor: { version: 1, from, to, entryRevision: entry.contentRevision ?? 0, prefix: between(from - 48, from).slice(-48), suffix: between(to, to + 48).slice(0, 48), status: "attached" },
    });
  });
  await expect(box(page)).toBeFocused();
}

for (const where of ["left", "middle", "right"] as const)
  test(`one card under words at the ${where} of the line, inside its pane`, async ({ page }) => {
    await page.setViewportSize({ width: 1135, height: 900 });
    const ids = await seedPlaces(page);
    await call(page, "setOn", true);
    await single(page);
    await expect(page.locator(".comment-single-card")).toHaveCount(0);
    await call(page, "select", ids[where]);
    await expect(card(page)).toHaveAttribute("aria-label", `Comment on “${WORDS[where]}”`);
    await expect(page.locator(".comment-layer > article")).toHaveCount(0);
    await expectInside(page);
    const words = await wordsBox(page, WORDS[where]);
    const { card: at } = await places(page);
    expect(at.top, "under the words").toBeGreaterThanOrEqual(words.bottom - 1);
    expect(at.top, "just under them").toBeLessThanOrEqual(words.bottom + 8);
    expect(Math.min(at.right, words.right) - Math.max(at.left, words.left), "not off to one side").toBeGreaterThan(0);
    expect(Math.abs(at.width - 240), "the slim width, where the pane has it").toBeLessThanOrEqual(0.5);
  });

test("in a split pane at its floor the card is inside the pane, for words anywhere in the line", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 900 });
  const ids = await seedPlaces(page);
  await call(page, "setOn", true);
  await split(page, 850, true);
  const pane = page.locator(".split-pane[data-side=\"left\"] .writer-scroll");
  expect((await pane.boundingBox())!.width, "the pane is at its floor").toBeLessThan(120);
  for (const where of ["left", "middle", "right"] as const) {
    await call(page, "select", ids[where]);
    await expect(card(page)).toHaveAttribute("aria-label", `Comment on “${WORDS[where]}”`);
    await expectInside(page, pane);
  }
});

test("a split pane wide enough for part of a card: the card is moved sideways into it", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 900 });
  const ids = await seedPlaces(page);
  await call(page, "setOn", true);
  await split(page, 1440);
  const pane = page.locator(".split-pane[data-side=\"left\"] .writer-scroll");
  await call(page, "select", ids.middle);
  await expectInside(page, pane);
  const { card: at } = await places(page, pane);
  expect(Math.abs(at.width - 240), "the slim width, not squeezed to one side of the words").toBeLessThanOrEqual(0.5);
});

/** The animations the shared popovers start. */
const watchAnimations = (page: Page) =>
  page.addInitScript(() => {
    const made = ((window as any).__made = []) as { who: string; frames: string }[];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames: any, options: any) {
      if (this.classList.contains("popover"))
        made.push({ who: this.classList.contains("comment-single-card") ? "card" : "menu", frames: JSON.stringify([frames, options]) });
      return animate.call(this, frames, options);
    };
  });
const animations = (page: Page, who: "card" | "menu") =>
  page.evaluate((w) => (window as any).__made.filter((m: { who: string }) => m.who === w).map((m: { frames: string }) => m.frames) as string[], who);

for (const motion of ["no-preference", "reduce"] as const)
  test(`chosen after a key, it opens as a toolbar menu opened by key does (${motion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await watchAnimations(page);
    await page.setViewportSize({ width: 2560, height: 900 });
    const ids = await seedComments(page, ["attached"]);
    await call(page, "setOn", true);
    await split(page, 2560, false, false);
    await page.getByRole("button", { name: "Insert", exact: true }).first().focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".dropdown-menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await call(page, "select", ids.attached);
    await expect(popup(page)).toBeVisible();
    const menu = await animations(page, "menu");
    const own = await animations(page, "card");
    if (motion === "reduce") return expect([menu, own]).toEqual([[], []]);
    expect(own.length).toBeGreaterThan(0);
    expect(own[0]).toBe(menu[0]);
  });

test("Escape closes it and focus is in the words", async ({ page }) => {
  const ids = await open(page);
  await call(page, "select", ids.attached);
  await card(page).focus();
  await page.keyboard.press("Escape");
  await expect(page.locator(".comment-single-card")).toHaveCount(0);
  expect((await store(page)).selectedId).toBeNull();
  await expect(editor(page)).toBeFocused();
});

test("a click outside closes a plain chosen card, and not one that waits for words or holds typed text", async ({ page }) => {
  const ids = await open(page);
  const outside = () => page.locator(".topbar").click({ position: { x: 5, y: 5 } });
  for (const id of [ids.attached, ids.section]) {
    await call(page, "select", id);
    await expect(popup(page)).toBeVisible();
    await outside();
    await expect(page.locator(".comment-single-card"), id).toHaveCount(0);
  }
  for (const id of [ids.lost, ids.ambiguous, ids.deleted]) {
    await call(page, "select", id);
    await expect(popup(page)).toBeVisible();
    await outside();
    await expect(popup(page), id).toBeVisible();
  }
  await call(page, "select", ids.attached);
  await card(page).getByRole("button", { name: "Edit", exact: true }).click();
  await page.keyboard.type(" Kept.");
  await outside();
  await expect(box(page)).toHaveValue("Comment attached. Kept.");
});

test("in a two-pane split, one card, where the words were clicked", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 900 });
  const ids = await seedComments(page, ["attached"], { many: 1 });
  await call(page, "setOn", true);
  await split(page, 1440, false, false);
  const right = page.locator(".split-pane[data-side=\"right\"]");
  await right.locator(`.comment-hl[data-comment-id="${ids.many[0]}"]`).click();
  await expect(right.locator(".comment-single-card .comment-card")).toHaveCount(1);
  await expect(page.locator(".comment-single-card")).toHaveCount(1);
  await page.locator(`.comment-hl[data-comment-id="${ids.attached}"]`).click();
  await expect(page.locator(".split-pane[data-side=\"left\"] .comment-single-card:not([data-state=\"closing\"])")).toHaveCount(1);
  await expect(popup(page)).toHaveCount(1);
});

for (const [kind, line] of [["section", "On the whole section"], ["lost", "Its words were deleted"], ["ambiguous", "More than one passage matches"]] as const)
  test(`a comment with no words (${kind}) has its card at the top of the pane, also scrolled`, async ({ page }) => {
    const ids = await open(page);
    await page.setViewportSize({ width: 1135, height: 600 });
    await single(page);
    await call(page, "select", ids[kind]);
    await expect(card(page)).toContainText(line);
    const atTop = async () =>
      expect.poll(async () => {
        const { card, pane } = await places(page);
        return card.top >= pane.top && card.top <= pane.top + 90 && card.right <= pane.right ? "at the top" : `${card.top} in ${pane.top}`;
      }).toBe("at the top");
    await atTop();
    await expectInside(page);
    await page.locator(".writer-scroll").evaluate((el) => (el.scrollTop = el.scrollHeight));
    await atTop();
  });

test("a comment of a deleted section shows the one card that lists both", async ({ page }) => {
  const ids = await open(page);
  await call(page, "select", ids.deleted);
  await expect(popup(page)).toContainText("From deleted sections (2)");
  await expect(popup(page).locator(".comment-row")).toHaveCount(2);
  await expect(popup(page).locator(".comment-row").first()).toBeVisible();
  await expectInside(page);
});

test("a long comment in the narrowest split: the card is inside the pane and scrolls inside itself", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 900 });
  const ids = await seedPlaces(page, "A long remark about these words. ".repeat(60));
  await call(page, "setOn", true);
  await split(page, 850, true);
  const pane = page.locator(".split-pane[data-side=\"left\"] .writer-scroll");
  await call(page, "select", ids.middle);
  await expectInside(page, pane);
  expect(await popup(page).evaluate((el) => el.scrollHeight - el.clientHeight), "it scrolls").toBeGreaterThan(20);
  expect(await inside(page, [".comment-single-card .choice-actions button"])).toEqual([]);
});

test("in the narrowest split every button of a lost comment and of a draft is whole inside the card", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 900 });
  const ids = await seedComments(page);
  await call(page, "setOn", true);
  await split(page, 850, true);
  const pane = page.locator(".split-pane[data-side=\"left\"] .writer-scroll");
  await call(page, "select", ids.lost);
  await expectInside(page, pane);
  expect(await inside(page, [".comment-single-card .choice-actions button", ".comment-single-card input"])).toEqual([]);
  await call(page, "select", null);
  await beginDraft(page, "attached words");
  await page.keyboard.type("A draft.");
  await expectInside(page, pane);
  expect(await inside(page, [".comment-single-card .choice-actions button", ".comment-single-card textarea"])).toEqual([]);
});

test("a draft whose words are deleted: other words are selected with the mouse, the card stays, and Enter saves", async ({ page }) => {
  await open(page);
  await beginDraft(page, "attached words");
  await page.keyboard.type("Elsewhere.");
  await selectWords(page, "attached words");
  await page.keyboard.press("Backspace");
  await expect(card(page)).toContainText("Its words are gone.");
  const attach = popup(page).getByRole("button", { name: "Attach to selection" });
  await expect(attach).toBeDisabled();
  const words = await wordsBox(page, "mirror");
  await page.mouse.dblclick((words.left + words.right) / 2, (words.top + words.bottom) / 2);
  await expect(card(page)).toBeVisible();
  await attach.click();
  await expect(box(page)).toBeFocused();
  await expect(box(page)).toHaveValue("Elsewhere.");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await saved(page)).filter((a) => a.text === "Elsewhere.").map((a) => a.quote.trim())).toEqual(["mirror"]);
});

test("a draft and a chosen comment are one card; Escape on the comment brings the draft back with its text", async ({ page }) => {
  const ids = await open(page);
  await call(page, "select", ids.attached);
  await beginDraft(page, "the rest");
  await expect(page.locator(".comment-single-card .comment-card")).toHaveCount(1);
  await page.keyboard.type("Half.");
  await call(page, "select", ids.section);
  await expect(card(page)).toHaveAttribute("aria-label", "Comment on the whole section");
  await expect(page.locator(".comment-single-card")).toHaveCount(1);
  await card(page).focus();
  await page.keyboard.press("Escape");
  await expect(box(page)).toHaveValue("Half.");
  await box(page).focus();
  await page.keyboard.press("Escape");
  await expect(page.locator(".comment-single-card")).toHaveCount(0);
});

test("a comment open for Edit keeps its text from a wide window to a narrow one and back", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 900 });
  const ids = await seedComments(page, ["attached"]);
  await call(page, "setOn", true);
  const column = page.locator(`.comment-layer > article[data-comment="${ids.attached}"]`);
  await column.click();
  await column.getByRole("button", { name: "Edit", exact: true }).click();
  await page.keyboard.type(" More.");
  await page.setViewportSize({ width: 1135, height: 900 });
  await single(page);
  await expect(box(page)).toHaveValue("Comment attached. More.");
  await box(page).evaluate((el: HTMLTextAreaElement) => { el.focus(); el.setSelectionRange(el.value.length, el.value.length); });
  await page.keyboard.type(" And more.");
  await page.setViewportSize({ width: 2560, height: 900 });
  await expect(column.getByRole("textbox", { name: "Comment", exact: true })).toHaveValue("Comment attached. More. And more.");
});

test("a comment open for Edit comes back when nothing else shows, and its Escape works from its buttons too", async ({ page }) => {
  const ids = await open(page);
  await call(page, "select", ids.attached);
  await card(page).getByRole("button", { name: "Edit", exact: true }).click();
  await page.keyboard.type(" Kept.");
  const back = () => expect(box(page), "the typed words are on screen").toHaveValue("Comment attached. Kept.");
  // Another comment, closed by a click elsewhere.
  await call(page, "select", ids.section);
  await expect(card(page)).toHaveAttribute("aria-label", "Comment on the whole section");
  await page.locator(".topbar").click({ position: { x: 5, y: 5 } });
  await back();
  // A new comment, cancelled.
  await beginDraft(page, "the rest");
  await expect(box(page)).toHaveValue("");
  await page.keyboard.press("Escape");
  await back();
  // Ticked meanwhile.
  await popup(page).getByRole("checkbox").click();
  await back();
  await popup(page).getByRole("button", { name: "Save" }).focus();
  await page.keyboard.press("Escape");
  await expect(box(page)).toHaveCount(0);
});

for (const kind of ["draft", "edit", "deleted section"] as const)
  test(`the keyboard stays in the card through wide, single and slim (${kind})`, async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 900 });
    const ids = await seedComments(page, ["attached", "deleted"]);
    await call(page, "setOn", true);
    if (kind === "draft") {
      await selectWords(page, "the rest");
      await page.keyboard.press("Alt+Meta+m");
    } else {
      if (kind === "deleted section") await page.locator(".comment-layer").getByRole("button", { name: /From deleted sections/ }).click();
      await call(page, "select", kind === "edit" ? ids.attached : ids.deleted);
      await page.locator(".comment-layer").getByRole("button", { name: "Edit", exact: true }).click();
    }
    const field = page.locator(".comment-layer").getByRole("textbox", { name: "Comment", exact: true });
    await expect(field).toBeFocused();
    const was = await editor(page).innerText();
    await page.keyboard.type("A");
    for (const [width, mode, key] of [[1135, "single", "B"], [1440, "slim", "C"], [1135, "single", "D"]] as const) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(async () => (await store(page)).cardsMode).toBe(mode);
      await expect(field, mode).toBeFocused();
      await page.keyboard.type(key);
    }
    await expect(field).toHaveValue(/ABCD$/);
    expect(await editor(page).innerText(), "nothing typed went into the text").toBe(was);
  });

test("a passage longer than the pane: its card is whole, at the top, wherever the page is scrolled", async ({ page }) => {
  await page.setViewportSize({ width: 1135, height: 800 });
  const passage = Array.from({ length: 700 }, (_, i) => `word${i}`).join(" ");
  const [entryId] = await seedSections(page, { count: 2, blocks: (i) => [text(i === 0 ? `Before. ${passage}` : "The last section."), text("After it.")] });
  const [id] = await putComments(page, [{ entryId, quote: passage, text: "On all of it." }]);
  await call(page, "setOn", true);
  await single(page);
  for (const top of [0, 300]) {
    await page.locator(".writer-scroll").evaluate((el, top) => (el.scrollTop = top), top);
    await call(page, "select", id);
    await expectInside(page);
    expect(await inside(page, [".comment-single-card .choice-actions button"]), `scrolled ${top}`).toEqual([]);
    await call(page, "select", null);
  }
});

test("Focus mode: the chosen card stays with its highlight until Escape, and a draft stays", async ({ page }) => {
  const ids = await open(page);
  await call(page, "select", ids.attached);
  await expect(popup(page)).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Shift+p");
  await page.keyboard.type("Focus mode");
  await page.keyboard.press("Enter");
  // Asked for is asked for (C13): Focus mode leaves the chosen one, and nothing else.
  await expect(page.locator(".comment-hl")).toHaveText("attached words");
  await expect(popup(page)).toBeVisible();
  await editor(page).focus();
  await page.keyboard.press("Escape");
  await expect(page.locator(".comment-hl")).toHaveCount(0);
  await expect(page.locator(".comment-single-card")).toHaveCount(0);
  await beginDraft(page, "the rest");
  await expect(box(page)).toBeVisible();
});

test("the footnote note never covers a card", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 900 });
  await seedComments(page, ["attached"]);
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const id = "00000000-0000-4000-9000-000000000077";
    p.entries[0].content.content[1].content.push({ type: "footnoteReference", attrs: { id } });
    p.research = { sources: [], notes: [], footnotes: [{ id, text: "A note about these words." }] };
    localStorage.setItem(key, JSON.stringify(p));
  });
  await page.reload();
  await expect(editor(page)).toBeVisible();
  await call(page, "setOn", true);
  await expect(page.locator(".comment-layer > article")).toHaveCount(1);
  await page.locator(".writing-surface [data-footnote-id]").hover();
  const note = page.locator(".note-peek");
  await expect(note).toBeVisible();
  const n = (await note.boundingBox())!;
  const c = (await page.locator(".comment-layer > article").boundingBox())!;
  expect(n.x >= c.x + c.width || n.x + n.width <= c.x || n.y >= c.y + c.height || n.y + n.height <= c.y, `${JSON.stringify(n)} over ${JSON.stringify(c)}`).toBe(true);
});

for (const [button, key] of [["Delete", "Enter"], ["Mark as done", "Space"]] as const)
  test(`${button} by key on the single card: the keyboard is in the text`, async ({ page }) => {
    const ids = await open(page);
    await call(page, "select", ids.attached);
    await popup(page).getByRole(button === "Delete" ? "button" : "checkbox", { name: button }).focus();
    await page.keyboard.press(key);
    await expect(page.locator(".comment-single-card")).toHaveCount(0);
    await expect(editor(page)).toBeFocused();
  });

test("in a split, a comment chosen in the other pane is the only card; the draft comes back with its text", async ({ page }) => {
  const [, two] = await seedSections(page, { count: 2, blocks: (i) => [text(i === 0 ? "Under them all." : "The last section.")] });
  const [other] = await putComments(page, [{ entryId: two, quote: "last section", text: "Over there." }]);
  await call(page, "setOn", true);
  await split(page, 1135, false, false);
  await beginDraft(page, "Under them all");
  await page.keyboard.type("Half a thought.");
  await expect(popup(page)).toHaveCount(1);
  await call(page, "select", other);
  await expect(card(page).filter({ hasText: "Over there." })).toHaveCount(1);
  await expect(popup(page)).toHaveCount(1);
  await expect(box(page)).toHaveCount(0);
  await call(page, "select", null);
  await expect(popup(page)).toHaveCount(1);
  await expect(box(page)).toHaveValue("Half a thought.");
});

// C11's refusal: a second comment is not begun over typed words. The draft is what shows then.
for (const panes of [1, 2])
  test(`with another comment chosen, a refused second comment shows the draft, not the chosen card (${panes} pane${panes > 1 ? "s" : ""})`, async ({ page }) => {
    const sections = await seedSections(page, { count: 2, blocks: (i) => [text(i === 0 ? "Under them all, and more." : "The last section.")] });
    const [other] = await putComments(page, [{ entryId: sections[panes - 1], quote: panes > 1 ? "last section" : "and more", text: "Over there." }]);
    await call(page, "setOn", true);
    if (panes > 1) await split(page, 1135, false, false);
    else {
      await page.setViewportSize({ width: 1135, height: 900 });
      await single(page);
    }
    await beginDraft(page, "Under them all");
    await page.keyboard.type("Half a thought.");
    await call(page, "select", other);
    await expect(card(page).filter({ hasText: "Over there." })).toHaveCount(1);
    const surface = page.locator(".writing-surface").nth(panes - 1);
    await selectWords(page, panes > 1 ? "The last" : "them all", surface);
    await page.keyboard.press("Alt+Meta+m");
    await expect(page.locator(".notice")).toContainText("Finish or cancel the comment you started");
    await expect(box(page)).toBeFocused();
    await expect(box(page)).toHaveValue("Half a thought.");
    await expect(popup(page)).toHaveCount(1);
    expect((await store(page)).selectedId).toBeNull();
  });
