import { test, expect } from "@playwright/test";
import { create, dense, seedBlocks, setPageView } from "./pages-helpers";
import { editorCaughtUp } from "./editor-sync";

// ED-11: Cmd+Home and Cmd+End move to the start and the end of the document.
async function openLongDocument(page: import("@playwright/test").Page) {
  await create(page, "Document ends");
  await seedBlocks(page, dense(60));
  await setPageView(page, false);
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  // Focus first and let ProseMirror's post-focus timer pass, so it cannot put its old caret back over the click's
  // (CI-3s1). The caret goes in the middle paragraph.
  await editor.focus();
  await editorCaughtUp(editor);
  await editor.locator(":scope > p").nth(30).click();
  await caretSettledIn(page, "P30");
  return editor;
}

/**
 * Waits until the page's selection AND the editor's own selection are a caret in paragraph `label`,
 * with the editor focused. A click moves the page's selection first and the editor takes it over a
 * moment later; the Shift chords grow from the editor's anchor, so a key pressed in between grows
 * from the old place (seen once at three workers: anchor P0 instead of P30).
 */
const caretSettledIn = (page: import("@playwright/test").Page, label: string) =>
  expect
    .poll(async () => ({
      dom: (await selectionState(page)).focusText,
      ...(await page.getByRole("textbox", { name: "Writing editor", exact: true }).evaluate((element: any) => {
        const { selection } = element.editor.state;
        const labelOf = (text: string) => text.match(/^P\d+/)?.[0] ?? null;
        return {
          anchor: labelOf(selection.$anchor.parent.textContent),
          head: labelOf(selection.$head.parent.textContent),
          empty: selection.empty,
          focused: element.editor.view.hasFocus(),
        };
      })),
    }))
    .toEqual({ dom: label, anchor: label, head: label, empty: true, focused: true });

const inView = (page: import("@playwright/test").Page, text: string) =>
  page.evaluate((needle) => {
    const p = [...document.querySelectorAll(".ProseMirror > p")].find((el) => el.textContent?.match(/^P\d+/)?.[0] === needle);
    if (!p) return false;
    const box = p.getBoundingClientRect();
    return box.bottom > 0 && box.top < window.innerHeight;
  }, text);

const selectionState = (page: import("@playwright/test").Page) =>
  page.evaluate(() => {
    const s = window.getSelection()!;
    const para = (n: Node | null) => (n?.nodeType === 3 ? n.parentElement : (n as Element | null))?.closest(".ProseMirror > p");
    const label = (n: Node | null) => para(n)?.textContent?.match(/^P\d+/)?.[0] ?? null;
    return {
      collapsed: s.isCollapsed,
      anchorText: label(s.anchorNode),
      focusText: label(s.focusNode),
      focusAtEnd: s.focusNode ? s.focusOffset === (s.focusNode.textContent ?? "").length : false,
    };
  });

test("Cmd+End goes to the end of the document, Cmd+Home to the start", async ({ page }) => {
  const editor = await openLongDocument(page);
  await page.keyboard.press("ControlOrMeta+End");
  await expect.poll(() => inView(page, "P59")).toBe(true);
  expect(await selectionState(page)).toMatchObject({ collapsed: true, focusText: "P59", focusAtEnd: true });
  await page.keyboard.press("ControlOrMeta+Home");
  await expect.poll(() => inView(page, "P0")).toBe(true);
  const start = await selectionState(page);
  expect(start).toMatchObject({ collapsed: true, focusText: "P0" });
  expect(await editor.evaluate(() => (window.getSelection()!.focusOffset))).toBe(0);
});

test("Shift+Cmd+End selects to the end of the document, Shift+Cmd+Home to the start", async ({ page }) => {
  await openLongDocument(page);
  await page.keyboard.press("ControlOrMeta+Shift+End");
  await expect.poll(() => inView(page, "P59")).toBe(true);
  expect(await selectionState(page)).toMatchObject({ collapsed: false, anchorText: "P30", focusText: "P59", focusAtEnd: true });
  // Put the caret back in the middle and select upward.
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).locator(":scope > p").nth(30).click();
  await caretSettledIn(page, "P30");
  await page.keyboard.press("ControlOrMeta+Shift+Home");
  await expect.poll(() => inView(page, "P0")).toBe(true);
  expect(await selectionState(page)).toMatchObject({ collapsed: false, anchorText: "P30", focusText: "P0" });
});
