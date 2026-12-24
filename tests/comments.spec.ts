import { expect, test, type Locator, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { setPageView } from "./pages-helpers";
import { showTuckedSidebar as showTuckedSidebarHere } from "./helpers/settings";
import { goToComments } from "./helpers/goToComments";
import { tabKey } from "./helpers/tab";

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
}

async function selectedStartOffset(editor: Locator) {
  return editor.evaluate((root) => {
    const range = window.getSelection()?.getRangeAt(0);
    if (!range) return null;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let offset = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node === range.startContainer) return offset + range.startOffset;
      offset += node.textContent?.length ?? 0;
    }
    return null;
  });
}

// Anchor behavior needs a real edit at paragraph start. Use the installed
// macOS user shortcut there; Home has separate coverage in ci-indent/toolbar.
async function moveToTextblockStart(editor: Locator) {
  const key = await editor.evaluate(() => /Mac|iP(hone|ad|od)/.test(navigator.platform) ? "Control+a" : "Home");
  await editor.press(key);
  await expect.poll(() => editor.evaluate((element: any) => ({
    offset: element.editor.state.selection.$from.parentOffset,
    empty: element.editor.state.selection.empty,
    domOffset: window.getSelection()?.anchorOffset,
  }))).toEqual({ offset: 0, empty: true, domOffset: 0 });
}

/** The saved comment, as the browser version keeps it. */
async function savedComment(page: Page) {
  return page.evaluate((quote) => {
    for (const key of Object.keys(localStorage).filter((k) => k.startsWith("folio.preview.project."))) {
      const found = JSON.parse(localStorage.getItem(key)!).annotations?.find((a: any) => a.text === quote);
      if (found) return { quote: found.quote, status: found.anchor.status, lost: found.anchor.lost, from: found.anchor.from, to: found.anchor.to };
    }
    return null;
  }, "Keep the second passage");
}

test("comment anchors retain the second duplicate, keep what is left of it, detach when all of it is deleted, and reattach by selection", async ({
  page,
}) => {
  const title = "Comment anchor duplicates";
  await page.goto("/");
  await create(page, title);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Echo gap Echo");
  await editor.focus();
  await editorCaughtUp(editor);
  await editor.press("End");
  await editorCaughtUp(editor);
  for (let index = 0; index < 4; index += 1)
    await page.keyboard.press("Shift+ArrowLeft");
  await expect
    .poll(() => editor.evaluate(() => window.getSelection()?.toString() ?? ""))
    .toBe("Echo");
  await editorCaughtUp(editor); // the comment is made from the editor's own selection
  await page.getByRole("button", { name: "Comment on selection" }).click();
  await page.getByLabel("Comment", { exact: true }).fill("Keep the second passage");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await editor.locator("p").first().click();
  await moveToTextblockStart(editor);
  await page.keyboard.insertText("New ");
  await expect(editor).toContainText("New Echo gap Echo");
  await expect(page.locator(".save-status")).toHaveText("Saved", {
    timeout: 10_000,
  });

  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page
    .locator(".project-row")
    .filter({ hasText: title })
    .locator("button")
    .first()
    .click();
  const reopenedEditor = page.getByRole("textbox", { name: "Writing editor" });
  await expect(reopenedEditor).toContainText("New Echo gap Echo");
  await goToComments(page);
  const comment = page
    .locator("article.feature-item")
    .filter({ hasText: "Keep the second passage" });
  await comment.getByRole("button", { name: "Go to passage" }).click();
  await reopenedEditor.focus();
  await expect.poll(() => selectedStartOffset(reopenedEditor)).toBe(13);
  await expect(reopenedEditor).toContainText("New Echo gap Echo");

  // One letter less: the comment stays on the letters that remain.
  await reopenedEditor.press("ArrowRight");
  await editorCaughtUp(reopenedEditor);
  await reopenedEditor.press("Backspace");
  await expect(reopenedEditor).toHaveText("New Echo gap Ech");
  await expect.poll(() => savedComment(page)).toEqual({ quote: "Ech", status: "attached", from: 14, to: 17 });
  // All of it gone: lost at its spot, and the other "Echo" does not take it.
  for (let index = 0; index < 3; index += 1) await reopenedEditor.press("Backspace");
  await expect.poll(() => savedComment(page)).toEqual({ quote: "E", status: "detached", lost: true, from: 14, to: 14 });
  await goToComments(page);
  await expect(comment).toContainText("Detached from text");

  await comment.getByRole("button", { name: "Reattach to selection" }).click();
  await expect(reopenedEditor).toBeVisible();
  const attach = page.getByRole("button", { name: "Attach comment to selection" });
  await expect(attach).toBeDisabled();
  // Pointer selection is the primary reattachment journey. Keep keyboard-only
  // recent-focus/Home behavior separate from this exact passage check.
  await reopenedEditor.locator("p").first().click();
  await editorCaughtUp(reopenedEditor); // the click gave focus: the editor's own selection is settled before the keys
  await moveToTextblockStart(reopenedEditor);
  for (let index = 0; index < 4; index += 1)
    await page.keyboard.press("ArrowRight");
  await editorCaughtUp(reopenedEditor);
  for (let index = 0; index < 4; index += 1)
    await page.keyboard.press("Shift+ArrowRight");
  await expect
    .poll(() => reopenedEditor.evaluate(() => window.getSelection()?.toString() ?? ""))
    .toBe("Echo");
  await expect(attach).toBeEnabled();
  await attach.click();

  await expect(comment).not.toContainText("Detached from text");
  // Returning to Projects flushes the save queue before reopening the persisted
  // project, so the new attachment cannot pass only from the current UI state.
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.locator(".project-row").filter({ hasText: title }).locator("button").first().click();
  if (!(await comment.isVisible()))
    await goToComments(page);
  await expect(comment).not.toContainText("Detached from text");
  await comment.getByRole("button", { name: "Go to passage" }).click();
  await reopenedEditor.focus();
  await expect.poll(() => selectedStartOffset(reopenedEditor)).toBe(4);
});

test("multi-paragraph captured quote keeps the citation in its last paragraph across one undo/redo", async ({
  page,
}) => {
  await page.goto("/");
  await create(page, "Multi-paragraph quote");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Opening prose.");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Authors", { exact: true }).fill("Avery Example");
  await page.getByLabel("Title", { exact: true }).fill("Quoted Work");
  await page.getByRole("button", { name: "Capture quote" }).click();
  await page.getByRole("button", { name: "Source", exact: true }).click();
  await page.getByRole("option", { name: /Avery Example -- Quoted Work/ }).click();
  const firstParagraph = Array.from({ length: 51 }, (_, index) => `Opening${index}`).join(" ");
  const finalParagraph = Array.from({ length: 51 }, (_, index) => `Ending${index}`).join(" ");
  await page.getByLabel("Quotation").fill(`${firstParagraph}\n\n${finalParagraph}`);
  await page.getByLabel("Page", { exact: true }).fill("48");
  await page.getByRole("button", { name: "Save and insert" }).click();

  const quote = editor.locator("blockquote");
  await expect(quote.locator("[data-footnote-id]")).toHaveCount(1);
  await expect(quote.locator("p")).toHaveCount(2);
  await expect(quote.locator("p").first()).toContainText("Opening0");
  const finalQuoteParagraph = quote.locator("p").last();
  await expect(finalQuoteParagraph).toContainText("Ending50");
  await expect(finalQuoteParagraph.locator("[data-footnote-id]")).toHaveCount(1);
  await expect(quote.locator("[data-footnote-id]")).toHaveCount(1);

  await editor.focus();
  await page.keyboard.press(process.platform === "darwin" ? "Meta+z" : "Control+z");
  await expect(editor.locator("blockquote")).toHaveCount(0);
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(0);
  await page.keyboard.press(process.platform === "darwin" ? "Meta+Shift+z" : "Control+Shift+z");
  await expect(editor.locator("blockquote p")).toHaveCount(2);
  await expect(editor.locator("blockquote p").last().locator("[data-footnote-id]")).toHaveCount(1);
});

// HS-9: commenting opens a draft card beside the selected words with a Comment field and Save/Cancel; Escape saves nothing.
async function selectAllText(page: Page, text: string) {
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.fill(text);
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+a");
  await expect.poll(() => editor.evaluate(() => (window.getSelection()?.toString() ?? "").length)).toBeGreaterThan(0);
}

const LONG = Array.from({ length: 60 }, (_, i) => `word${i % 10}`).join(" ").slice(0, 300);

test("HS-9: commenting opens the draft card with its Comment field focused and no dialog; Escape saves nothing", async ({ page }) => {
  await page.goto("/");
  await create(page, "Comment quote short");
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.fill("New Echo gap Echo");
  await editor.focus();
  await editor.press("End");
  for (let index = 0; index < 4; index += 1) await page.keyboard.press("Shift+ArrowLeft");
  await expect.poll(() => editor.evaluate(() => window.getSelection()?.toString() ?? "")).toBe("Echo");
  await page.getByRole("button", { name: "Comment on selection" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const card = page.locator(".comment-layer article.comment-card:not(.comment-measure *)");
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute("aria-label", "Comment on “Echo”");
  await expect(card.getByLabel("Comment", { exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await goToComments(page);
  await expect(page.locator("article.feature-item")).toHaveCount(0);
});

test("HS-9: a 300-character selection opens a draft card with no dialog", async ({ page }) => {
  await page.goto("/");
  await create(page, "Comment quote long");
  await selectAllText(page, LONG);
  await page.getByRole("button", { name: "Comment on selection" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const card = page.locator(".comment-layer article.comment-card:not(.comment-measure *)");
  await expect(card).toBeVisible();
  await expect(card.getByLabel("Comment", { exact: true })).toBeFocused();
  await expect(card).toHaveAttribute("aria-label", `Comment on “${LONG}”`);
});

test("HS-9: at 850 x 600 with a 300-character selection the draft card's Comment field and Save are in the window and Save keeps the comment", async ({ page }) => {
  await page.setViewportSize({ width: 850, height: 600 });
  await page.goto("/");
  await create(page, "Comment quote small");
  await selectAllText(page, LONG);
  const open = async () => {
    await selectAllText(page, LONG);
    await page.getByRole("button", { name: "Comment on selection" }).click();
  };
  await page.getByRole("button", { name: "Comment on selection" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const card = page.locator(".comment-layer article.comment-card:not(.comment-measure *)");
  const inWindow = async (locator: Locator, what: string) => {
    const box = (await locator.boundingBox())!;
    expect(box, `${what} is drawn`).not.toBeNull();
    expect(box.x, `${what} left`).toBeGreaterThanOrEqual(0);
    expect(box.y, `${what} top`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `${what} right`).toBeLessThanOrEqual(850);
    expect(box.y + box.height, `${what} bottom`).toBeLessThanOrEqual(600);
  };
  const field = card.getByLabel("Comment", { exact: true });
  await inWindow(field, "the Comment field");
  const save = card.getByRole("button", { name: "Save", exact: true });
  await inWindow(save, "Save");
  await field.fill("Small window comment");
  await field.focus();
  let reached = false;
  for (let i = 0; i < 4 && !reached; i++) {
    await page.keyboard.press(tabKey(page));
    reached = await save.evaluate((el) => el === document.activeElement);
  }
  expect(reached, "Tab from the field reaches Save").toBe(true);
  await save.click();
  await expect(field).toHaveCount(0);
  await showTuckedSidebarHere(page);
  await goToComments(page);
  await expect(page.locator("article.feature-item")).toHaveCount(1);
  // Reopened on a selection, Escape closes it and nothing more is saved.
  await page.locator(".group-title").filter({ hasText: /^Manuscript$/ }).click();
  await open();
  await expect(card.getByLabel("Comment", { exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(card.getByLabel("Comment", { exact: true })).toHaveCount(0);
  await showTuckedSidebarHere(page);
  await goToComments(page);
  await expect(page.locator("article.feature-item")).toHaveCount(1);
});

test("HS-9 pictures: the comment draft card with a short and a long selection, light and dark, at 2560 x 1415 and 850 x 600", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await page.goto("/");
  await create(page, "Comment quote shots");
  for (const size of [{ width: 2560, height: 1415 }, { width: 850, height: 600 }]) {
    await page.setViewportSize(size);
    for (const [name, text] of [["echo", "Echo"], ["long", LONG]] as const) {
      await selectAllText(page, text);
      await page.getByRole("button", { name: "Comment on selection" }).click();
      await expect(page.locator(".comment-layer article.comment-card:not(.comment-measure *)")).toBeVisible();
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        await page.screenshot({ path: testInfo.outputPath(`hs9-${name}-${size.width}x${size.height}-${scheme}.png`) });
      }
      await page.keyboard.press("Escape");
      await expect(page.locator(".comment-layer").getByLabel("Comment", { exact: true })).toHaveCount(0);
    }
  }
});
