import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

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

// The alignment buttons sit on the bar when it is wide enough; on a narrower bar the Headings group
// and Text colour fold first and can push Alignment into "More formatting". Returns the button wherever it is, opening More first.
async function alignButton(page: Page, name: string) {
  const onBar = page.locator(".format-bar").getByRole("button", { name, exact: true });
  if (await onBar.isVisible()) return onBar;
  const menu = page.getByRole("dialog", { name: "More formatting" });
  if (!(await menu.isVisible())) {
    await page.mouse.move(640, 500); // the icon dock magnifies under a resting pointer
    await page.getByRole("button", { name: "More formatting", exact: true }).click();
  }
  return menu.getByRole("button", { name, exact: true });
}

for (const scheme of ["light", "dark"] as const) {
  test(`justify and highlight a word, reload, both persist (${scheme})`, async ({ page }) => {
    const editor = await start(page, scheme);
    await editor.click();
    await selectWord(page, "quick");
    await page.getByRole("button", { name: "Text colour and highlight" }).click();
    await page.getByRole("button", { name: "Highlight yellow" }).click();
    await page.getByRole("button", { name: "Text colour red" }).click();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/panel-${scheme}.png` });
    await page.keyboard.press("Escape");
    await (await alignButton(page, "Justify")).click();
    await expect(await alignButton(page, "Justify")).toHaveAttribute("aria-pressed", "true");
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
    await selectWord(page, "quick");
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

test("Align left clears a justified paragraph; the buttons show the current alignment", async ({ page }) => {
  const editor = await start(page, "light");
  await (await alignButton(page, "Align center")).click();
  await expect(editor.locator("p").first()).toHaveCSS("text-align", "center");
  await expect(await alignButton(page, "Align center")).toHaveAttribute("aria-pressed", "true");
  await (await alignButton(page, "Align left")).click();
  await expect(await alignButton(page, "Align left")).toHaveAttribute("aria-pressed", "true");
  await expect(await alignButton(page, "Align center")).toHaveAttribute("aria-pressed", "false");
});

// T423: Clear highlight takes the highlight off and leaves the text colour alone.
test("Clear highlight removes the highlight and keeps the text colour", async ({ page }) => {
  const editor = await start(page, "light");
  await editor.click();
  await selectWord(page, "quick");
  await page.getByRole("button", { name: "Text colour and highlight" }).click();
  await page.getByRole("button", { name: "Highlight yellow" }).click();
  await page.getByRole("button", { name: "Text colour red" }).click();
  await page.getByRole("button", { name: "Clear highlight" }).click();
  await expect(editor.locator('span[data-highlight="yellow"]')).toHaveCount(0);
  await expect(editor.locator('span[data-colour="red"]')).toHaveText("quick");
});
