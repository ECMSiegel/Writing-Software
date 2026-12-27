import { expect, type Locator, type Page } from "@playwright/test";
import { showTuckedSidebar } from "./settings";

// What the two "the line holds" specs (line-hold, line-hold-scroll) do alike.

export async function frames(page: Page, n = 2) {
  await page.evaluate((count) => new Promise<void>((resolve) => {
    let left = count;
    const step = () => (--left <= 0 ? resolve() : requestAnimationFrame(step));
    requestAnimationFrame(step);
  }), n);
}

export async function openResearch(page: Page) {
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-aside")).toBeVisible();
}
export async function closeResearch(page: Page) {
  await page.getByRole("button", { name: "Close research" }).click();
  await expect(page.locator(".research-aside")).toHaveCount(0);
}
/** Drags a divider `by` px sideways, in steps, as a hand does. */
export async function drag(page: Page, name: string, by: number, steps = 12) {
  const box = (await page.getByRole("separator", { name }).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(x + (by * i) / steps, y);
    await frames(page, 1);
  }
  await page.mouse.up();
}
export const focusMode = (page: Page) => page.keyboard.press("Shift+ControlOrMeta+f");

/** Where the text starts in the pane (below a pinned ruler strip) and where it ends, in window px. */
export const viewEdges = (editor: Locator) => editor.evaluate((el: HTMLElement) => {
  const sc = el.closest<HTMLElement>(".writer-scroll")!;
  const box = sc.getBoundingClientRect();
  const strip = sc.querySelector(".ruler-strip")?.getBoundingClientRect();
  return { top: Math.max(box.top, strip?.height ? strip.bottom : -Infinity), bottom: box.bottom, height: box.height };
});

/** A position `into` characters into the textblock that starts with `start`; a negative `into` is the block's end. */
export const posIn = (editor: Locator, start: string, into = 3) => editor.evaluate((el: any, [text, by]: [string, number]) => {
  let found = -1;
  el.editor.state.doc.descendants((node: any, pos: number) => {
    if (found < 0 && node.isTextblock && node.textContent.startsWith(text)) found = pos + 1 + (by < 0 ? node.content.size : by);
    return found < 0;
  });
  return found;
}, [start, into] as [string, number]);

/** Puts the caret at `pos` and focuses the writer, without scrolling. */
export const caretAt = (editor: Locator, pos: number) => editor.evaluate((el: any, at: number) => {
  el.editor.commands.setTextSelection(at);
  el.editor.view.dom.focus({ preventScroll: true });
}, pos);
