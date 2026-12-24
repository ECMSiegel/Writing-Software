import { expect, test, type Locator, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { seedSections } from "./helpers/sectionScroll";

// C11: commenting while the view is off turns it on with a card ready to type in.

const UNDO = process.platform === "darwin" ? "Meta+z" : "Control+z";
const COMMENT_KEY = "Alt+Meta+m";

type View = { on: boolean; draft: { id: string; text: string; quote: string; entryId: string } | null };
const viewOf = (page: Page): Promise<View> => page.evaluate(() => (window as any).__commentView.get());
const editorOf = (page: Page) => page.getByRole("textbox", { name: /^Writing editor/ }).first();
const draftCard = (page: Page) => page.locator(".comment-layer > article.comment-card");
const draftBox = (page: Page) => page.locator(".comment-layer").getByRole("textbox", { name: "Comment", exact: true });
const commentButton = (page: Page) => page.getByRole("button", { name: "Comment on selection", exact: true });
const sectionRow = (page: Page, n: number) => page.locator(".sidebar").getByRole("button", { name: `Section ${n}`, exact: true });

async function savedAnnotations(page: Page) {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."));
    if (!key) return [];
    return (JSON.parse(localStorage.getItem(key)!).annotations ?? []) as { id: string; text: string; quote: string; entryId: string }[];
  });
}

async function openSeed(page: Page, width = 2560, height = 1440) {
  await page.addInitScript(() => ((window as unknown as { __COMMENT_VIEW_TEST__: boolean }).__COMMENT_VIEW_TEST__ = true));
  await page.setViewportSize({ width, height });
  const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const sections = await seedSections(page, {
    count: 2,
    blocks: (i) => i === 0
      ? [p("First alpha words and second beta words stand here.")]
      : [p("Another section with gamma words.")],
  });
  return { sections, editor: editorOf(page) };
}

async function selectWords(box: Locator, words: string) {
  await box.focus();
  await editorCaughtUp(box);
  await box.evaluate((el: any, target) => {
    let found = -1;
    el.editor.state.doc.descendants((n: any, pos: number) => {
      if (found < 0 && n.isText) {
        const at = n.text.indexOf(target);
        if (at >= 0) found = pos + at;
      }
    });
    if (found < 0) throw new Error(`Words not found: ${target}`);
    el.editor.commands.setTextSelection({ from: found, to: found + target.length });
  }, words);
  await editorCaughtUp(box);
}

test("commenting with the view off turns it on with a focused draft card, Enter saves, and Cmd+Z removes it", async ({ page }) => {
  const { editor } = await openSeed(page);
  expect((await viewOf(page)).on).toBe(false);

  await selectWords(editor, "alpha words");
  await commentButton(page).click();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(async () => (await viewOf(page)).on).toBe(true);
  await expect(draftBox(page)).toBeFocused();

  await page.keyboard.type("Check this claim");
  await page.keyboard.press("Enter");

  await expect(draftBox(page)).toHaveCount(0);
  await expect(draftCard(page)).toContainText("Check this claim");
  await expect.poll(() => savedAnnotations(page)).toMatchObject([{ quote: "alpha words", text: "Check this claim" }]);

  await editor.focus();
  await page.keyboard.press(UNDO);
  await expect.poll(() => savedAnnotations(page)).toEqual([]);
  await expect(draftCard(page)).toHaveCount(0);
});

test("Escape cancels the draft and saves nothing", async ({ page }) => {
  const { editor } = await openSeed(page);
  await selectWords(editor, "alpha words");
  await commentButton(page).click();

  await expect(draftBox(page)).toBeFocused();
  await page.keyboard.type("Unsaved thought");
  await page.keyboard.press("Escape");

  await expect(draftBox(page)).toHaveCount(0);
  await expect.poll(async () => (await viewOf(page)).draft).toBeNull();
  await expect.poll(() => savedAnnotations(page)).toEqual([]);
});

test("a draft with no text is replaced when commenting on other words", async ({ page }) => {
  const { editor } = await openSeed(page);
  await selectWords(editor, "alpha words");
  await commentButton(page).click();
  await expect(draftBox(page)).toBeFocused();
  const firstId = (await viewOf(page)).draft?.id;

  await selectWords(editor, "beta words");
  await commentButton(page).click();

  await expect.poll(async () => (await viewOf(page)).draft?.quote).toBe("beta words");
  expect((await viewOf(page)).draft?.id).not.toBe(firstId);
  await expect(draftBox(page)).toBeFocused();

  await page.keyboard.type("On beta");
  await page.keyboard.press("Enter");
  await expect.poll(() => savedAnnotations(page)).toMatchObject([{ quote: "beta words", text: "On beta" }]);
});

test("typing in a draft and pressing Comment again keeps its text, focuses it, and shows a Notice", async ({ page }) => {
  const { editor } = await openSeed(page);
  await selectWords(editor, "alpha words");
  await commentButton(page).click();
  await expect(draftBox(page)).toBeFocused();
  await page.keyboard.type("Keep this draft");

  await selectWords(editor, "beta words");
  await commentButton(page).click();

  await expect(page.locator(".notice")).toContainText("Finish or cancel the comment you started first.");
  await expect(draftBox(page)).toBeFocused();
  await expect(draftBox(page)).toHaveValue("Keep this draft");
  expect((await viewOf(page)).draft?.quote).toBe("alpha words");
});

test("pressing Comment in another section keeps the draft and names the first section in the Notice", async ({ page }) => {
  const { editor } = await openSeed(page);
  await selectWords(editor, "alpha words");
  await commentButton(page).click();
  await expect(draftBox(page)).toBeFocused();
  await page.keyboard.type("Keep from section one");

  await sectionRow(page, 2).click();
  await expect(editor).toContainText("gamma words");
  await selectWords(editor, "gamma words");
  await commentButton(page).click();

  await expect(page.locator(".notice")).toContainText("Finish or cancel the comment you started in Section 1 first.");
  expect((await viewOf(page)).draft?.text).toBe("Keep from section one");
  expect((await viewOf(page)).draft?.quote).toBe("alpha words");

  await sectionRow(page, 1).click();
  await expect(draftBox(page)).toHaveValue("Keep from section one");
  await draftBox(page).focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => savedAnnotations(page)).toMatchObject([{ quote: "alpha words", text: "Keep from section one" }]);
});

test("Option+Cmd+M turns comment view on and focuses a new draft card", async ({ page }) => {
  const { editor } = await openSeed(page);
  await selectWords(editor, "alpha words");
  await page.keyboard.press(COMMENT_KEY);

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(async () => (await viewOf(page)).on).toBe(true);
  await expect(draftBox(page)).toBeFocused();
});

// ---- from the review of C11 ----
const comments = (page: Page) => page.evaluate(() => {
  const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
  return (JSON.parse(localStorage.getItem(key)!).annotations ?? []) as { text: string; quote: string; entryId: string; anchor: { from: number; to: number; status: string } }[];
});
const turnOff = (page: Page) => page.evaluate(() => (window as any).__commentView.setOn(false));
const inPane = async (page: Page) => {
  const box = await draftCard(page).boundingBox();
  const pane = (await page.locator(".writer-scroll").first().boundingBox())!;
  return !!box && box.y >= pane.y && box.y + box.height <= pane.y + pane.height;
};
/** A draft with words on "alpha words", as a writer makes it. */
async function writeDraft(page: Page, editor: Locator, text: string) {
  await selectWords(editor, "alpha words");
  await commentButton(page).click();
  await expect(draftBox(page)).toBeFocused();
  await page.keyboard.type(text);
}

test("refused with the view off: it comes on and the draft's card takes the keyboard, also when it is pages away", async ({ page }) => {
  await page.addInitScript(() => ((window as any).__COMMENT_VIEW_TEST__ = true));
  await page.setViewportSize({ width: 2560, height: 1440 });
  const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  await seedSections(page, { count: 1, blocks: () => [p("First alpha words."), ...Array.from({ length: 150 }, (_, n) => p(`Line ${n}.`)), p("The omega words end it.")] });
  const editor = editorOf(page);
  await writeDraft(page, editor, "Far away");
  await turnOff(page);
  await expect(draftBox(page)).toHaveCount(0);
  await selectWords(editor, "omega words");
  await editor.evaluate((el: any) => el.editor.commands.scrollIntoView());
  await page.keyboard.press(COMMENT_KEY);
  await expect(page.locator(".notice")).toContainText("Finish or cancel the comment you started first.");
  await expect(draftBox(page)).toBeFocused();
  await expect(draftBox(page)).toHaveValue("Far away");
  await expect.poll(() => inPane(page)).toBe(true);
});

test("refused from another section with the view off: its section, opened, shows the draft with the keyboard in it", async ({ page }) => {
  const { editor } = await openSeed(page);
  await writeDraft(page, editor, "Left behind");
  await turnOff(page);
  await sectionRow(page, 2).click();
  await expect(editor).toContainText("gamma words");
  await selectWords(editor, "gamma words");
  await commentButton(page).click();
  await expect(page.locator(".notice")).toContainText("Finish or cancel the comment you started in Section 1 first.");
  await sectionRow(page, 1).click();
  await expect(draftBox(page)).toBeFocused();
  await expect(draftBox(page)).toHaveValue("Left behind");
});

test("a click on another toolbar button from a card gives the keyboard to the text at once", async ({ page }) => {
  const { editor } = await openSeed(page);
  await writeDraft(page, editor, "Mine");
  await page.evaluate(() => document.addEventListener("click", () => ((window as any).__after = document.activeElement?.className)));
  await page.locator(".format-bar").getByRole("button", { name: /^Bold/ }).click();
  expect(await page.evaluate(() => (window as any).__after)).toContain("ProseMirror");
  await expect(draftBox(page)).toHaveValue("Mine");
});

test("a draft of blanks only, which cannot be saved, is replaced", async ({ page }) => {
  const { editor } = await openSeed(page);
  await writeDraft(page, editor, "  ");
  await selectWords(editor, "beta words");
  await commentButton(page).click();
  await expect.poll(async () => (await viewOf(page)).draft?.quote).toBe("beta words");
  await expect(draftBox(page)).toHaveValue("");
});

test("from the command palette: a new draft and a refused one both have the keyboard", async ({ page }) => {
  const { editor } = await openSeed(page);
  const run = async () => {
    await page.keyboard.press("Meta+Shift+p");
    await page.keyboard.type("comment on sel");
    await page.keyboard.press("Enter");
  };
  await selectWords(editor, "alpha words");
  await run();
  await expect(draftBox(page)).toBeFocused();
  await page.keyboard.type("By palette");
  await selectWords(editor, "beta words");
  await run();
  await expect(page.locator(".notice")).toContainText("Finish or cancel");
  await expect(draftBox(page)).toBeFocused();
  await expect(draftBox(page)).toHaveValue("By palette");
});

test("only a picture selected: it says what to do", async ({ page }) => {
  const { editor } = await openSeed(page);
  await selectWords(editor, "alpha words");
  await editor.evaluate((el: any) => {
    const { editor } = el;
    editor.commands.insertContentAt(editor.state.doc.content.size, { type: "image", attrs: { assetId: "a".repeat(64), alt: "" } });
    editor.state.doc.descendants((n: any, at: number) => { if (n.type.name === "image") editor.commands.setNodeSelection(at); });
  });
  await commentButton(page).click();
  await expect(page.locator(".notice")).toContainText("Select words to comment on.");
  expect((await viewOf(page)).draft).toBeNull();
});

test("Scroll through sections: a comment on words of the second section is that section's", async ({ page }) => {
  await page.addInitScript(() => ((window as any).__COMMENT_VIEW_TEST__ = true));
  await page.setViewportSize({ width: 2560, height: 1440 });
  const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const ids = await seedSections(page, { count: 3, scroll: true, blocks: (i) => [p(`Words${i} stand here.`)] });
  const second = page.getByRole("textbox", { name: "Writing editor, Section 2", exact: true });
  await second.click();
  await selectWords(second, "Words1");
  await commentButton(page).click();
  await expect(draftBox(page)).toBeFocused();
  await page.keyboard.type("On two");
  const third = page.getByRole("textbox", { name: "Writing editor, Section 3", exact: true });
  await third.click();
  await selectWords(third, "Words2");
  await commentButton(page).click();
  await expect(draftBox(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => comments(page)).toMatchObject([{ entryId: ids[1], quote: "Words1", text: "On two", anchor: { status: "attached" } }]);
  await expect(page.locator(".comment-hl")).toHaveText(["Words1"]);
});

test("letters typed just before the key: the comment is on its words, also after a reload", async ({ page }) => {
  const { editor } = await openSeed(page);
  await selectWords(editor, "First");
  await page.keyboard.press("ArrowLeft");
  await editorCaughtUp(editor);
  await page.keyboard.type("New ");
  await page.keyboard.press("Shift+Meta+ArrowRight");
  await editorCaughtUp(editor);
  await page.keyboard.press(COMMENT_KEY);
  await page.keyboard.type("Q");
  await page.keyboard.press("Enter");
  const quote = "First alpha words and second beta words stand here.";
  await expect.poll(() => comments(page)).toMatchObject([{ quote, text: "Q", anchor: { from: 5, to: 5 + quote.length, status: "attached" } }]);
  await expect(page.locator(".comment-hl")).toHaveText([quote]);
  await page.reload();
  await page.evaluate(() => (window as any).__commentView.setOn(true));
  await expect(page.locator(".comment-hl")).toHaveText([quote]);
});

test("Undo in the draft's box takes back its own letters and nothing of the text", async ({ page }) => {
  const { editor } = await openSeed(page);
  await selectWords(editor, "First");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.type("New ");
  await writeDraft(page, editor, "Letters");
  await page.keyboard.press(UNDO);
  await expect(draftBox(page)).not.toHaveValue("Letters");
  await expect(editor).toContainText("New First alpha words");
  await page.keyboard.press("Escape");
  await expect(editor).toBeFocused();
  await page.keyboard.press(UNDO);
  await expect(editor).not.toContainText("New");
});

test("a comment begun in another project leaves this one's draft where it is", async ({ page }) => {
  const { editor } = await openSeed(page);
  await writeDraft(page, editor, "Of the first project");
  const tab = page.locator(".project-tab > button:first-child").first();
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Other");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.locator(".project-tab")).toHaveCount(2);
  await editor.click();
  await page.keyboard.type("Other words");
  await page.keyboard.press(COMMENT_KEY);
  await expect(draftBox(page)).toBeFocused();
  await page.keyboard.type("Of the second");
  await tab.click();
  await expect(editor).toContainText("alpha words");
  await expect(draftBox(page)).toHaveValue("Of the first project");
});

test("two panes: a second comment in the other pane brings the keyboard to the draft", async ({ page }) => {
  await openSeed(page);
  await sectionRow(page, 2).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  const left = page.locator('.split-pane[data-side="left"] .writing-surface');
  const right = page.locator('.split-pane[data-side="right"] .writing-surface');
  await left.click();
  await writeDraft(page, left, "In a pane");
  await right.click();
  await selectWords(right, "gamma words");
  await commentButton(page).click();
  await expect(page.locator(".notice")).toContainText("Finish or cancel the comment you started");
  await expect(draftBox(page)).toBeFocused();
  await expect(draftBox(page)).toHaveValue("In a pane");
});

test("a draft whose section was deleted, the view off: Comment brings its card back with the keyboard", async ({ page }) => {
  const { editor } = await openSeed(page);
  await writeDraft(page, editor, "Orphan");
  await turnOff(page);
  await sectionRow(page, 2).click();
  await expect(editor).toContainText("gamma words");
  await sectionRow(page, 1).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  const confirm = page.getByRole("dialog").getByRole("button", { name: /^Delete/ });
  if (await confirm.count()) await confirm.first().click();
  await expect(sectionRow(page, 1)).toHaveCount(0);
  await selectWords(editor, "gamma words");
  await commentButton(page).click();
  await expect(draftBox(page)).toBeFocused();
  await expect(draftBox(page)).toHaveValue("Orphan");
});

for (const size of [{ width: 1440, height: 900 }, { width: 2560, height: 1440 }] as const) {
  test(`pictures ${size.width}x${size.height}: draft opened by the button, and Notice when a second comment is refused`, async ({ page }, testInfo) => {
    test.skip(process.env.PW_BROWSER !== "webkit" || !process.env.C11_PICTURES, "WebKit review pictures only");
    const { editor } = await openSeed(page, size.width, size.height);
    await selectWords(editor, "alpha words");
    await commentButton(page).click();
    await expect(draftBox(page)).toBeFocused();
    await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await page.screenshot({ path: testInfo.outputPath(`draft-${size.width}x${size.height}-${scheme}.png`) });
    }
    await page.keyboard.type("Keep this draft");
    await selectWords(editor, "beta words");
    await commentButton(page).click();
    await expect(page.locator(".notice")).toContainText("Finish or cancel the comment you started first.");
    await expect(draftBox(page)).toBeFocused();
    await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await page.screenshot({ path: testInfo.outputPath(`notice-${size.width}x${size.height}-${scheme}.png`) });
    }
  });
}
