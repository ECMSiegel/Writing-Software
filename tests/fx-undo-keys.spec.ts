import { expect, test, type Locator, type Page } from "@playwright/test";

// FX-5 (ledger FX-e, NATIVE step 15 b): after Cite here, Cmd+Z takes back the citation, then each typing step and
// the new paragraph, one press at a time, and stops only when the toolbar's Undo has nothing left either. The
// owner's run stopped after two presses while the toolbar's Undo was still lit.

async function apaProject(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "APA 7 student paper", exact: true }).click();
  await page.getByLabel("Project title").fill("Undo keys");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

async function enterSource(page: Page) {
  const panel = page.locator(".research-panel");
  if (!(await panel.isVisible())) await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(panel).toBeVisible();
  const manual = page.getByRole("button", { name: "Enter manually" });
  if (!(await manual.isVisible())) await page.getByRole("button", { name: "Add sources" }).click();
  await manual.click();
  await page.getByLabel("Title", { exact: true }).fill("Coastal Methods");
  await page.getByLabel("Authors", { exact: true }).fill("Tunde Okafor");
  await page.getByLabel("Year", { exact: true }).fill("2019");
}

type State = { text: string; blocks: number; cites: number };

const state = (editor: Locator) =>
  editor.evaluate((el: any): State => {
    const doc = el.editor.state.doc;
    let cites = 0;
    doc.descendants((node: any) => {
      if (node.type.name === "footnoteReference") cites++;
    });
    return { text: doc.textContent, blocks: doc.childCount, cites };
  });

async function citedParagraph(page: Page) {
  await apaProject(page);
  // The section first: opening it from the sidebar closes the Research panel, which then opens beside it.
  await page.getByRole("button", { name: "Introduction", exact: true }).first().click();
  await enterSource(page);
  // A fresh page, so the browser's own undo history holds none of the source form's typing (the owner's source
  // already existed): only what follows is on it.
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Undo keys", exact: true }).click();
  await page.getByRole("button", { name: "Introduction", exact: true }).first().click();
  const panel = page.locator(".research-panel");
  if (!(await panel.isVisible())) await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await panel.locator("button.source-toggle.row").filter({ hasText: "Coastal Methods" }).click();
  await expect(page.getByRole("button", { name: "Cite here", exact: true })).toBeVisible();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  const start = await state(editor);
  // A new paragraph, then two typing steps more than a second apart (the editor's history groups within 500 ms).
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1500);
  await page.keyboard.type("Alpha words.");
  await page.waitForTimeout(1500);
  await page.keyboard.type(" Beta words");
  await expect.poll(() => state(editor)).toMatchObject({ blocks: start.blocks + 1, cites: 0 });
  // A person reaches for Cite here more than 500 ms later, so the citation is its own history step (as in NATIVE step 15).
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(editor).toContainText("(Okafor, 2019)", { timeout: 5000 });
  await expect.poll(() => state(editor)).toMatchObject({ cites: 1 });
  return { editor, start };
}

async function pressesUndoEveryStep(page: Page, editor: Locator, start: State) {
  const undoButton = page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: "Undo", exact: true });
  const textOf = (s: State) => s.text.replace(start.text, "");
  const expected: { label: string; text: string; blocks: number; cites: number; undoEnabled: boolean }[] = [
    { label: "the citation gone", text: "Alpha words. Beta words", blocks: start.blocks + 1, cites: 0, undoEnabled: true },
    { label: '" Beta words" gone', text: "Alpha words.", blocks: start.blocks + 1, cites: 0, undoEnabled: true },
    { label: '"Alpha words." gone', text: "", blocks: start.blocks + 1, cites: 0, undoEnabled: true },
    { label: "the new paragraph gone", text: "", blocks: start.blocks, cites: 0, undoEnabled: false },
    { label: "nothing left: nothing changes", text: "", blocks: start.blocks, cites: 0, undoEnabled: false },
  ];
  // Counts the browser's own undo reaching the page as "historyUndo" input (the editor's history takes those too).
  await page.evaluate(() => {
    const w = window as unknown as { __historyUndo: string[] };
    w.__historyUndo = [];
    // Bubble phase: whether the app's capture-phase handler (undoKeys.ts) took the key before it got here.
    window.addEventListener("keydown", (e) => {
      if (e.key === "z") w.__historyUndo.push(`key@${(e.target as HTMLElement).tagName.toLowerCase()} taken=${e.defaultPrevented}`);
    });
    document.addEventListener("beforeinput", (e) => {
      if (e.inputType === "historyUndo") w.__historyUndo.push((e.target as HTMLElement).tagName.toLowerCase());
    }, true);
  });
  for (const [index, step] of expected.entries()) {
    // Where the key lands and what the editor's own history holds, for the notes when a press does nothing.
    const where = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      const ed = (document.querySelector(".ProseMirror") as any)?.editor;
      return `${a?.tagName.toLowerCase()}${a?.className ? "." + String(a.className).split(" ").join(".") : ""}` +
        `[${a?.getAttribute("aria-label") ?? ""}] editorCanUndo=${!!ed?.can().undo()}` +
        ` historyUndo so far=${(window as unknown as { __historyUndo: string[] }).__historyUndo.join(",")}`;
    });
    await page.keyboard.press("ControlOrMeta+z");
    await expect
      .poll(async () => {
        const s = await state(editor);
        return { text: textOf(s), blocks: s.blocks, cites: s.cites };
      }, { message: `press ${index + 1}: ${step.label} (focus before the press: ${where})` })
      .toEqual({ text: step.text, blocks: step.blocks, cites: step.cites });
    if (step.undoEnabled) await expect(undoButton, `press ${index + 1}: toolbar Undo still has a step`).toBeEnabled();
    else await expect(undoButton, `press ${index + 1}: toolbar Undo has nothing left`).toBeDisabled();
  }
}

test("Cmd+Z after Cite here takes back the citation, each typing step and the new paragraph, then stops with the toolbar's Undo", async ({ page }) => {
  const { editor, start } = await citedParagraph(page);
  // The text is not clicked: the keys go wherever Cite here left the focus.
  await pressesUndoEveryStep(page, editor, start);
});

test("the same after a click at the end of the paragraph", async ({ page }) => {
  const { editor, start } = await citedParagraph(page);
  // Past the end of the last line (not on the citation, which would open its card).
  const last = editor.locator("p").filter({ hasText: "Beta words" }).last();
  const box = (await last.boundingBox())!;
  await page.mouse.click(box.x + box.width - 4, box.y + box.height / 2);
  await expect.poll(() => editor.evaluate((el: any) => el.editor.view.hasFocus())).toBe(true);
  await pressesUndoEveryStep(page, editor, start);
});
