import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { editorCaughtUp } from "./editor-sync";

// MY24: alignment buttons, highlighter and text colour. A justified paragraph and a highlighted
// word survive a reload; every swatch is readable on the page in both themes.
// 1700px, not 1600: from about 1614px every bar button fits, so "Text colour and highlight" stays on the bar.
test.use({ viewport: { width: 1700, height: 900 } });

const SHOTS = process.env.MY_SHOTS ? "node_modules/.cache/personal-word-beta/t371-shots" : "";
const TEXT = "The quick brown fox jumps over the lazy dog and keeps running across the open field.";

// Select one word of the paragraph the way a drag would: a DOM range the editor reads back.
async function selectWord(page: Page, word: string) {
  await page.evaluate((w) => {
    const walker = document.createTreeWalker(document.querySelector(".writing-surface")!, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.textContent?.indexOf(w) ?? -1;
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + w.length);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      return;
    }
  }, word);
}

async function start(page: Page, scheme: "light" | "dark") {
  await page.emulateMedia({ colorScheme: scheme });
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await create(page, `Format ${scheme}`);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill(TEXT);
  return editor;
}

// FP26: one "Align" dropdown. It sits on the bar when wide enough; on a narrower bar it can fold into "More formatting".
async function alignTrigger(page: Page) {
  const onBar = page.locator(".format-bar").getByRole("button", { name: "Align", exact: true });
  if (await onBar.isVisible()) return onBar;
  const menu = page.getByRole("dialog", { name: "More formatting" });
  if (!(await menu.isVisible())) {
    await page.mouse.move(640, 500); // the icon dock magnifies under a resting pointer
    await page.getByRole("button", { name: "More formatting", exact: true }).click();
  }
  return menu.getByRole("button", { name: "Align", exact: true });
}
async function openAlign(page: Page) {
  await (await alignTrigger(page)).click();
  return page.getByRole("menu", { name: "Align" });
}
async function pickAlign(page: Page, name: string) {
  const menu = await openAlign(page);
  await menu.getByRole("menuitemradio", { name, exact: true }).click();
}
async function expectAlign(page: Page, name: string) {
  const menu = await openAlign(page);
  await expect(menu.getByRole("menuitemradio", { name, exact: true })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
}

for (const scheme of ["light", "dark"] as const) {
  test(`justify and highlight a word, reload, both persist (${scheme})`, async ({ page }) => {
    const editor = await start(page, scheme);
    await editor.click();
    // CI-3s2: the editor reads the word's selection on the selectionchange that follows; the toolbar click below would
    // act on the old caret before then. The editor has focus (fill, click): let its post-focus timer pass, select, wait.
    await editorCaughtUp(editor);
    await selectWord(page, "quick");
    await editorCaughtUp(editor);
    await page.getByRole("button", { name: "Text colour and highlight" }).click();
    await page.getByRole("button", { name: "Highlight yellow" }).click();
    await page.getByRole("button", { name: "Text colour red" }).click();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/panel-${scheme}.png` });
    await page.keyboard.press("Escape");
    await pickAlign(page, "Justify");
    await expectAlign(page, "Justify");
    await expect(editor.locator("p").first()).toHaveCSS("text-align", "justify");
    await expect(editor.locator('span[data-highlight="yellow"]')).toHaveText("quick");
    await expect(editor.locator('span[data-colour="red"]')).toHaveText("quick");
    if (SHOTS) {
      await editor.click();
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${SHOTS}/toolbar-${scheme}.png`, clip: { x: 270, y: 70, width: 1330, height: 50 } });
      await page.screenshot({ path: `${SHOTS}/writing-${scheme}.png`, clip: { x: 520, y: 110, width: 830, height: 200 } });
    }
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.waitForTimeout(800);
    await page.reload();
    const again = page.getByRole("textbox", { name: "Writing editor" });
    await expect(again.locator("p").first()).toHaveCSS("text-align", "justify");
    await expect(again.locator('span[data-highlight="yellow"]')).toHaveText("quick");
    await expect(again.locator('span[data-colour="red"]')).toHaveText("quick");
  });

  test(`each swatch reads on the ${scheme} page`, async ({ page }) => {
    const editor = await start(page, scheme);
    await editor.click();
    // CI-3s2: the editor reads the word's selection on the selectionchange that follows; the toolbar click below would
    // act on the old caret before then. The editor has focus (fill, click): let its post-focus timer pass, select, wait.
    await editorCaughtUp(editor);
    await selectWord(page, "quick");
    await editorCaughtUp(editor);
    const names = ["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"];
    const worst: string[] = [];
    await page.getByRole("button", { name: "Text colour and highlight" }).click();
    for (const name of names) {
      await page.getByRole("button", { name: `Text colour ${name}` }).click();
      await expect(page.locator(`.writing-surface span[data-colour="${name}"]`)).toHaveText("quick");
      const ratio = await page.evaluate(() => {
        const span = document.querySelector<HTMLElement>(".writing-surface span[data-colour]")!;
        const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
        const lum = ([r, g, b]: number[]) => {
          const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        let node: HTMLElement | null = span;
        while (node && /rgba\(.*, 0\)|transparent/.test(getComputedStyle(node).backgroundColor)) node = node.parentElement;
        const paper = rgb(getComputedStyle(node ?? document.body).backgroundColor);
        const [a, b] = [lum(rgb(getComputedStyle(span).color)), lum(paper)].sort((x, y) => y - x);
        return (a + 0.05) / (b + 0.05);
      });
      if (ratio < 4.5) worst.push(`${name} ${ratio.toFixed(2)}`);
    }
    expect(worst).toEqual([]);
  });
}

test("Align left clears a justified paragraph; the Align menu shows the current alignment", async ({ page }) => {
  const editor = await start(page, "light");
  await pickAlign(page, "Align centre");
  await expect(editor.locator("p").first()).toHaveCSS("text-align", "center");
  await expectAlign(page, "Align centre");
  await pickAlign(page, "Align left");
  await expectAlign(page, "Align left");
  const menu = await openAlign(page);
  await expect(menu.getByRole("menuitemradio", { name: "Align centre", exact: true })).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("Escape");
});

test("the Align trigger's icon follows the caret from a centred paragraph to a left one", async ({ page }) => {
  const editor = await start(page, "light");
  await editor.press("Enter");
  await editor.pressSequentially("second");
  await pickAlign(page, "Align centre");
  // CI-3s6: the Align row's action also focuses the editor on the next frame (Tiptap's focus()), which writes the
  // editor's caret back on the page; a click before that frame lost its caret for good. A frame requested now runs after it.
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
  const icon = async () => (await alignTrigger(page)).locator("svg").getAttribute("class");
  expect(await icon()).toContain("lucide-align-center");
  await editor.locator("p").first().click();
  await expect.poll(icon).toContain("lucide-align-left");
});

// FP26 repair: the Align menu keeps Dropdown's keys. Home/End go to the first/last row; Tab closes the menu.
test("in the Align menu Home and End go to the first and last rows, and Tab closes it", async ({ page }) => {
  await start(page, "light");
  const menu = await openAlign(page);
  const row = (name: string) => menu.getByRole("menuitemradio", { name, exact: true });
  await expect(row("Align left")).toBeFocused();
  await page.keyboard.press("End");
  await expect(row("Justify")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(row("Align left")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(menu).toBeHidden();
});

// On the bar, ArrowDown or ArrowUp on the closed trigger opens the menu on the current row, as Dropdown does.
test("ArrowDown and ArrowUp on the closed Align trigger open the menu on the current row", async ({ page }) => {
  await start(page, "light");
  await pickAlign(page, "Align centre");
  const trigger = page.locator(".format-bar").getByRole("button", { name: "Align", exact: true });
  const menu = page.getByRole("menu", { name: "Align" });
  const current = menu.getByRole("menuitemradio", { name: "Align centre", exact: true });
  for (const key of ["ArrowDown", "ArrowUp"]) {
    await trigger.focus();
    await expect(menu).toBeHidden();
    await page.keyboard.press(key);
    await expect(current).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
  }
});

// Inside More formatting the Align menu's first column starts where the More rows' icons do (within 1 px).
// MN-1 (0.7.0, master default D7): the Align rows gained a tick column before their icon, so that column,
// not the row name, now lines up with the More rows' icons (the names used to line up before the tick).
for (const width of [900, 1280]) {
  test(`inside More at ${width} px the Align menu's tick column lines up with the More rows' icons`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await start(page, "light");
    const align = await openAlign(page);
    await expect(align).toBeVisible();
    const more = page.getByRole("dialog", { name: "More formatting" });
    const moreIcon = await more.getByRole("button", { name: "Align", exact: true }).locator("svg").first().boundingBox();
    const rowTick = await align.getByRole("menuitemradio", { name: "Align left", exact: true }).locator(".dropdown-check").boundingBox();
    expect(Math.abs(rowTick!.x - moreIcon!.x), `tick ${rowTick!.x}, More icon ${moreIcon!.x}`).toBeLessThanOrEqual(1);
  });
}

// The four align actions have no default key in this build (formatMore.ts), so "still works" is checked
// through the command palette, which runs the same action ids.
test("each align action still runs from the palette", async ({ page }) => {
  const editor = await start(page, "light");
  const rows: [string, string][] = [
    ["Align centre", "center"],
    ["Align right", "right"],
    ["Justify", "justify"],
    ["Align left", "start"],
  ];
  for (const [label, css] of rows) {
    await editor.click();
    await page.keyboard.press("Meta+Shift+p");
    await page.keyboard.type(label);
    await page.keyboard.press("Enter");
    await expect(editor.locator("p").first()).toHaveCSS("text-align", css);
  }
});

for (const scheme of ["light", "dark"] as const) {
  for (const width of [900, 1280]) {
    test(`Align menu open, ${width} px, ${scheme} (screenshot)`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 800 });
      const editor = await start(page, scheme);
      await editor.click();
      await openAlign(page);
      await expect(page.getByRole("menu", { name: "Align" })).toBeVisible();
      await page.waitForTimeout(500);
      await page.screenshot({ path: testInfo.outputPath(`align-${width}-${scheme}.png`) });
    });
  }
}

// T423: Clear highlight takes the highlight off and leaves the text colour alone.
test("Clear highlight removes the highlight and keeps the text colour", async ({ page }) => {
  const editor = await start(page, "light");
  await editor.click();
  // CI-3s6: the toolbar acts on the editor's own selection, read only on the selectionchange that follows.
  await editorCaughtUp(editor);
  await selectWord(page, "quick");
  await editorCaughtUp(editor);
  expect(await editor.evaluate((el: any) => el.editor.state.doc.textBetween(el.editor.state.selection.from, el.editor.state.selection.to))).toBe("quick");
  await page.getByRole("button", { name: "Text colour and highlight" }).click();
  await page.getByRole("button", { name: "Highlight yellow" }).click();
  await page.getByRole("button", { name: "Text colour red" }).click();
  await page.getByRole("button", { name: "Clear highlight" }).click();
  await expect(editor.locator('span[data-highlight="yellow"]')).toHaveCount(0);
  await expect(editor.locator('span[data-colour="red"]')).toHaveText("quick");
});
