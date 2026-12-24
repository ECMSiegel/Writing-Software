import { expect, test, type Locator, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { seedSections } from "./helpers/sectionScroll";
import { insertAction } from "./helpers/toolbarMenus";

// Card B4: undoing a Move to Fragments puts the writer back on the passage, selected, at the height it had, and the
// move leaves no empty line behind.

type View = "one pane" | "split" | "scroll through sections";
const VIEWS: View[] = ["one pane", "split", "scroll through sections"];
const PASSAGE = "Paragraph 30 of part 1, long enough to be a line of its own.";
const paragraph = (section: number, n: number) => `Paragraph ${n} of part ${section}, long enough to be a line of its own.`;
const blocks = (i: number) => Array.from({ length: i ? 8 : 60 }, (_, n) =>
  ({ type: "paragraph", content: [{ type: "text", text: paragraph(i + 1, n + 1) }] }));

const move = (page: Page) => page.getByRole("button", { name: "Move to Fragments", exact: true });
const notice = (page: Page) => page.locator(".notice");
const noticeUndo = (page: Page) => notice(page).getByRole("button", { name: "Undo", exact: true });
const fragments = (page: Page) => page.locator('.sidebar-group[data-group="fragments"] .entry-row');
/** The editor that holds (or held) the paragraphs of this part. */
const part = (page: Page, n: number) => page.locator(".writing-surface").filter({ hasText: `of part ${n},` });

type State = { count: number; from: number; to: number; focused: boolean; selected: string };
const stateOf = (surface: Locator) => surface.evaluate((el: any): State => {
  const { view, state } = el.editor;
  const { from, to } = state.selection;
  return { count: state.doc.childCount, from, to, focused: view.hasFocus(), selected: state.doc.textBetween(from, to, "\n") };
});
/** Where the line at `pos` is drawn, from the top of the window. */
const heightOf = (surface: Locator, pos: number) => surface.evaluate((el: any, pos) => el.editor.view.coordsAtPos(pos, 1).top as number, pos);
const frames = (page: Page, n = 10) => page.evaluate((n) => new Promise<void>((done) => {
  const step = (left: number) => (left ? requestAnimationFrame(() => step(left - 1)) : done());
  step(n);
}), n);

async function start(page: Page, view: View = "one pane") {
  await page.setViewportSize({ width: 1600, height: 900 });
  await seedSections(page, { count: 2, blocks, scroll: view === "scroll through sections" });
  if (view === "split") {
    await page.locator(".sidebar .entry-row").filter({ hasText: "Section 2" }).first().click({ modifiers: ["ControlOrMeta"] });
    await expect(page.locator(".split-pane")).toHaveCount(2);
  }
  await expect(part(page, 1)).toBeVisible();
}

/** The caret goes into paragraph 30, in the middle of the view; answers with where the paragraph is. */
async function aim(page: Page) {
  const surface = part(page, 1);
  const line = surface.locator("p", { hasText: PASSAGE });
  await line.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await frames(page);
  await line.click();
  await editorCaughtUp(surface);
  const range = await surface.evaluate((el: any) => {
    const { $from } = el.editor.state.selection;
    return { from: $from.start() as number, to: $from.end() as number };
  });
  return { surface, ...range, top: await heightOf(surface, range.from) };
}

async function moved(page: Page, surface: Locator, rows = 1) {
  await expect(fragments(page)).toHaveCount(rows);
  await expect.poll(async () => (await stateOf(surface)).count, "no empty line is left").toBe(59);
}

/** The passage is back, selected, with the keyboard, where it was. */
async function back(page: Page, at: Awaited<ReturnType<typeof aim>>, what: string) {
  await expect(fragments(page), what).toHaveCount(0);
  await expect.poll(async () => (await stateOf(at.surface)).count, what).toBe(60);
  await frames(page);
  const now = await stateOf(at.surface);
  expect.soft(now.selected, `${what}: the passage is selected`).toBe(PASSAGE);
  expect.soft([now.from, now.to], `${what}: from and to`).toEqual([at.from, at.to]);
  expect.soft(now.focused, `${what}: the keyboard is in the text`).toBe(true);
  expect.soft(Math.abs((await heightOf(at.surface, at.from)) - at.top), `${what}: the line is at the height it had`).toBeLessThanOrEqual(2);
}

for (const view of VIEWS) {
  test(`${view}: Cmd+Z after Move to Fragments selects the passage again, and redo puts the caret where it was`, async ({ page }) => {
    await start(page, view);
    const at = await aim(page);
    await move(page).click();
    await moved(page, at.surface);
    await expect.soft(notice(page)).toContainText("Moved to Fragments.");
    await expect.soft(noticeUndo(page)).toBeVisible();
    await page.keyboard.press("ControlOrMeta+z");
    await back(page, at, "Cmd+Z");

    // Again, then a letter: two undos give the start, two redos the end.
    await move(page).click();
    await moved(page, at.surface);
    await page.keyboard.type("q");
    const line = at.surface.locator("p", { hasText: `q${paragraph(1, 31)}` });
    await expect(line).toHaveCount(1);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(line).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+z");
    await back(page, at, "the second Cmd+Z");
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await moved(page, at.surface);
    await frames(page);
    const redone = await stateOf(at.surface);
    expect.soft([redone.from, redone.to], "redo: the caret where the passage was").toEqual([at.from, at.from]);
    expect.soft(redone.focused, "redo: the keyboard is in the text").toBe(true);
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(line).toHaveCount(1);
  });
}

test("the Undo of the notice does the same, also after the view was scrolled away", async ({ page }) => {
  await start(page);
  const at = await aim(page);
  await move(page).click();
  await moved(page, at.surface);
  await at.surface.locator("p").first().evaluate((el) => el.scrollIntoView({ block: "start" }));
  await frames(page);
  await noticeUndo(page).click();
  await expect.poll(async () => (await stateOf(at.surface)).count).toBe(60);
  await expect.poll(async () => (await stateOf(at.surface)).selected, "the passage is selected").toBe(PASSAGE);
  expect((await stateOf(at.surface)).focused, "the keyboard is in the text").toBe(true);
  await expect(at.surface.locator("p", { hasText: PASSAGE }), "the passage is on screen").toBeInViewport();
});

test("the button gives the keyboard back to the text", async ({ page }) => {
  await start(page);
  const at = await aim(page);
  const row = page.locator(".sidebar .entry-row .entry-main").first();
  await row.focus();
  await expect(row).toBeFocused();
  await move(page).click();
  await moved(page, at.surface);
  await expect.poll(async () => (await stateOf(at.surface)).focused).toBe(true);
});

test("redo after a whole list was moved: the caret is at the start of the line that followed it", async ({ page }) => {
  const line = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const item = (text: string) => ({ type: "listItem", content: [line(text)] });
  await seedSections(page, { count: 1, blocks: () =>
    [line("Before the list."), { type: "bulletList", content: [item("One item."), item("Two item.")] }, line("After the list.")] });
  const surface = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await surface.getByText("One item.").click();
  await editorCaughtUp(surface);
  await surface.evaluate((el: any) => el.editor.state.doc.forEach((node: any, at: number) => {
    if (node.type.name === "bulletList") el.editor.commands.setTextSelection({ from: at + 3, to: at + node.nodeSize - 3 });
  }));
  await move(page).click();
  await expect(surface.locator("li")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(surface.locator("li")).toHaveCount(2);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(surface.locator("li")).toHaveCount(0);
  await frames(page);
  await page.keyboard.type("x");
  await expect(surface.locator("p")).toHaveText(["Before the list.", "xAfter the list."]);
});

test("undone from the new fragment's own page, the writer lands on the passage in its section", async ({ page }) => {
  await start(page);
  await page.locator(".sidebar .entry-row .entry-main").filter({ hasText: "Section 2" }).click();
  const surface = part(page, 2);
  const passage = paragraph(2, 3);
  await surface.locator("p", { hasText: passage }).click();
  await editorCaughtUp(surface);
  await move(page).click();
  await expect(fragments(page)).toHaveCount(1);
  await fragments(page).locator(".entry-main").click();
  const whole = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await expect(whole).toHaveText(passage);
  await whole.click();
  await editorCaughtUp(whole);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(fragments(page)).toHaveCount(0);
  await expect(surface, "Section 2 is on screen, not the first section").toBeVisible();
  await expect.poll(async () => (await stateOf(surface)).selected).toBe(passage);
  await expect.poll(async () => (await stateOf(surface)).focused).toBe(true);
});

test("undone from another section, the writer stays there", async ({ page }) => {
  await start(page);
  const at = await aim(page);
  await move(page).click();
  await moved(page, at.surface);
  await page.locator(".sidebar .entry-row .entry-main").filter({ hasText: "Section 2" }).click();
  const other = part(page, 2);
  await other.locator("p").first().click();
  await editorCaughtUp(other);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(fragments(page)).toHaveCount(0);
  await expect(other).toBeVisible();
  await expect.poll(async () => (await stateOf(other)).focused).toBe(true);
  // Back in the first section: the passage is there, and no selection has been waiting for it.
  await page.locator(".sidebar .entry-row .entry-main").filter({ hasText: "Section 1" }).click();
  await expect.poll(async () => (await stateOf(at.surface)).count).toBe(60);
  await frames(page);
  expect((await stateOf(at.surface)).selected).toBe("");
});

test("while edits are held, Move to Fragments takes nothing out of the page", async ({ page }) => {
  await page.addInitScript(() => void ((window as unknown as { __SAVE_GATE_TEST__: boolean }).__SAVE_GATE_TEST__ = true));
  await start(page);
  const at = await aim(page);
  type Held = Window & { __saveGate: { holdEdits(): Promise<(() => void) | null> }; __release: (() => void) | null };
  await page.evaluate(async () => {
    const w = window as unknown as Held;
    w.__release = await w.__saveGate.holdEdits();
  });
  // A held page takes no click or key; the menu bar of the Mac still reaches the app.
  await page.evaluate(() => void window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail: "keepAsFragment" })));
  await frames(page);
  expect((await stateOf(at.surface)).count, "the passage is still on the page").toBe(60);
  await expect(notice(page).filter({ hasText: "Moved to Fragments." })).toHaveCount(0);
  await expect(fragments(page)).toHaveCount(0);
  await page.evaluate(() => (window as unknown as Held).__release!());
});

test("a picture moved and undone is selected as a picture: a letter takes its place and nothing else", async ({ page }) => {
  const line = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  await seedSections(page, { count: 1, blocks: () => [line("Before."), line("After."), line("End.")] });
  const surface = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await surface.getByText("Before.").click();
  await editorCaughtUp(surface);
  const chooser = page.waitForEvent("filechooser");
  await insertAction(page, "Insert image");
  const DOT = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
  await (await chooser).setFiles({ name: "dot.png", mimeType: "image/png", buffer: Buffer.from(DOT, "base64") });
  const alt = page.locator('input[aria-label="Image alternative text"]');
  await alt.fill("A dot");
  await alt.press("Enter");
  const picture = surface.locator("figure.doc-image");
  await expect(picture).toHaveCount(1);
  await editorCaughtUp(surface);
  const words = await surface.locator("p").allTextContents();
  await surface.evaluate((el: any) => el.editor.state.doc.forEach((node: any, at: number) => {
    if (node.type.name === "image") el.editor.commands.setNodeSelection(at);
  }));
  await move(page).click();
  await expect(fragments(page)).toHaveCount(1);
  await expect(picture).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(picture).toHaveCount(1);
  await frames(page);
  expect.soft(await surface.evaluate((el: any) => el.editor.state.selection.toJSON().type)).toBe("node");
  await page.keyboard.type("q");
  await expect(picture).toHaveCount(0);
  await expect.poll(async () => (await surface.locator("p").allTextContents()).filter((text) => text !== "q"), "the words around it").toEqual(words);
});

for (const [where, n, line] of [["another section", 2, 5], ["its own section", 1, 55]] as const)
  test(`scroll through sections: the passage off screen, undone from ${where}: the view and the keyboard stay, and a letter replaces nothing`, async ({ page }) => {
    await start(page, "scroll through sections");
    const at = await aim(page);
    await move(page).click();
    await moved(page, at.surface);
    const here = part(page, n).locator("p", { hasText: paragraph(n, line) });
    await here.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(400); // the sections around the view are drawn
    await here.click();
    await editorCaughtUp(part(page, n));
    await expect(at.surface.locator("p", { hasText: paragraph(1, 29) })).not.toBeInViewport();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(fragments(page)).toHaveCount(0);
    await frames(page);
    await expect(here).toBeInViewport();
    expect((await stateOf(part(page, n))).focused, "the keyboard stays").toBe(true);
    await page.keyboard.type("Q");
    await expect(part(page, n).locator("p", { hasText: "Q" })).toHaveCount(1);
    await expect(at.surface.locator("p", { hasText: PASSAGE }), "the passage is whole").toHaveCount(1);
    await expect(here.or(part(page, n).locator("p", { hasText: "Q" })).first(), "the letter is on screen").toBeInViewport();
  });
