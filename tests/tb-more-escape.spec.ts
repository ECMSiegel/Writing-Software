import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// TB-3: Escape from Align inside More keeps the keys in More (L046 second try: Escape, then Up and Return went into the text).

const settled = (page: Page) => page.waitForFunction(() => document.getAnimations().length === 0);

async function openMore(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.goto("/");
  await create(page, "More escape");
  const editor = page.locator(".ProseMirror").first();
  await editor.click();
  await page.keyboard.type("One line of text.");
  await page.mouse.move(Math.round(size.width * 0.3), size.height - 10); // off the bar: the icon dock magnifies under a resting pointer
  await page.getByRole("button", { name: "More formatting", exact: true }).click();
  const more = page.getByRole("dialog", { name: "More formatting" });
  await expect(more).toBeVisible();
  await settled(page);
  return { more, editor };
}

// WebKit's Tab skips buttons unless the Mac's keyboard navigation is on; Option+Tab reaches them, as on the Mac.
const TAB = process.env.PW_BROWSER === "webkit" ? "Alt+Tab" : "Tab";

async function tabTo(page: Page, row: Locator) {
  for (let i = 0; i < 40 && !(await row.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press(TAB);
  await expect(row).toBeFocused();
}

const inside = async (inner: Locator, outer: Locator) => {
  const a = (await inner.boundingBox())!;
  const b = (await outer.boundingBox())!;
  return a.y >= b.y - 1 && a.y + a.height <= b.y + b.height + 1;
};

/** The document's content and selection, to show that no key reached the text. */
const doc = (editor: Locator) =>
  editor.evaluate((el) => {
    const s = window.getSelection();
    return `${el.innerHTML}|${s?.anchorOffset}:${s?.focusOffset}`;
  });

for (const size of [
  { width: 862, height: 682 },
  { width: 850, height: 600 },
]) {
  test(`${size.width} x ${size.height}: after Escape from Align in More, Up and Return act in More and nothing reaches the text`, async ({ page }) => {
    const { more, editor } = await openMore(page, size);
    const alignRow = more.getByRole("button", { name: "Align", exact: true });
    const rows = more.locator("[data-popover-item]:visible");
    const names = await rows.evaluateAll((els) => els.map((el) => el.getAttribute("aria-label") ?? ""));
    const above = names[names.indexOf("Align") - 1];
    console.log(`TB-3 ${size.width}x${size.height}: the More row above Align is "${above}"`);
    const before = await doc(editor);

    await tabTo(page, alignRow);
    await page.keyboard.press("Enter");
    const choices = page.getByRole("menu", { name: "Align" }).getByRole("menuitemradio");
    await expect(choices.first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(alignRow, "Escape returns to the Align row").toBeFocused();
    await expect(more, "More stays open").toBeVisible();
    expect(await inside(alignRow, more), "Align row inside More").toBe(true);
    expect(await inside(rows.first(), more), "More's first row inside More").toBe(true);

    await page.keyboard.press("ArrowUp");
    const focused = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.className ?? "");
    console.log(`TB-3 ${size.width}x${size.height}: after Up focus is on "${focused}"`);
    expect(await doc(editor), "Up changed nothing in the text").toBe(before);
    await expect(more.getByRole("button", { name: above, exact: true }), `Up moves to "${above}"`).toBeFocused();

    await page.keyboard.press("Enter");
    expect(await doc(editor), "Return typed nothing into the text").toBe(before);
    await expect(page.getByRole("dialog", { name: above, exact: true }), `Return runs "${above}"`).toBeVisible();

    // There and back: reopen More if that closed it, then Align, its last choice, and Escape to the Align row.
    if (!(await more.isVisible())) await page.getByRole("button", { name: "More formatting", exact: true }).click();
    await tabTo(page, alignRow);
    await page.keyboard.press("Enter");
    await expect(choices.first()).toBeFocused();
    await page.keyboard.press("End");
    await expect(choices.last()).toBeFocused();
    await settled(page);
    // End inside Align stays in Align (reviewer's TB-1 note): its last choice, with the Align row, inside More.
    expect(await inside(choices.last(), more), "Align's last choice inside More").toBe(true);
    expect(await inside(alignRow, more), "Align row inside More at End").toBe(true);
    await page.keyboard.press("Escape");
    await expect(alignRow).toBeFocused();
    expect(await doc(editor), "the round trip typed nothing").toBe(before);
  });
}
