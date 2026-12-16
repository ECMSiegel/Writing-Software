import { expect, test, type Page } from "@playwright/test";
import { showTuckedSidebar } from "./helpers/settings";

// HS-8: a comment item's small line names its kind with a capital ("Comment -- Introduction"), and the quoted words
// sit under it at the item's left edge, in curly quotation marks, wrapping inside the item when long.

async function newProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

async function renameSection(page: Page, name: string) {
  await page.getByRole("button", { name: "Rename section" }).click();
  await page.getByLabel("Title", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText(name);
}

// Types the text, selects its last `length` characters and comments on them. Done at 1600 x 900, where the comment
// button is in the toolbar; the window size is put back after.
async function commentOnEnd(page: Page, text: string, length: number, note: string) {
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 1600, height: 900 });
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await editor.evaluate((root: any) => root.editor.commands.focus("end"));
  await page.keyboard.insertText(text);
  await editor.evaluate((root: any, n) => {
    const { state } = root.editor;
    const end = state.selection.to;
    root.editor.commands.setTextSelection({ from: end - n, to: end });
  }, length);
  await expect.poll(() => editor.evaluate(() => (window.getSelection()?.toString() ?? "").length)).toBe(length);
  await page.getByRole("button", { name: "Comment on selection" }).click();
  await page.getByLabel("Note", { exact: true }).fill(note);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.setViewportSize(size);
}

async function openComments(page: Page) {
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Comments$/ }).click();
  await expect(page.locator(".feature-panel")).toBeVisible();
  const size = page.viewportSize()!;
  await page.mouse.move(size.width - 10, size.height / 2);
  if ((await page.locator(".sidebar-shell.is-overlay.is-revealed").count()) > 0) await page.keyboard.press("Escape");
  await expect(page.locator(".sidebar-shell.is-overlay.is-revealed")).toHaveCount(0);
}

function item(page: Page, note: string) {
  return page.locator("article.feature-item").filter({ hasText: note });
}

async function measure(page: Page, note: string) {
  return item(page, note).evaluate((el) => {
    const b = el.getBoundingClientRect();
    const q = el.querySelector("blockquote")!;
    const qb = q.getBoundingClientRect();
    const style = getComputedStyle(q);
    const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
    return {
      small: el.querySelector("small")!.textContent,
      smallTop: el.querySelector("small")!.getBoundingClientRect().top,
      itemLeft: b.left,
      itemRight: b.right,
      quoteLeft: qb.left,
      quoteRight: qb.right,
      quoteHeight: qb.height,
      lineHeight,
      quoteText: q.textContent,
      scroll: q.scrollWidth,
      client: q.clientWidth,
    };
  });
}

const LONG = "Long words go here and keep on going. ".repeat(11).slice(0, 400);

test.describe("HS-8 comment item", () => {
  test("the small line names the kind and section; the quote sits at the item's left edge in curly quotes", async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await newProject(page, "Comment item");
    await renameSection(page, "Introduction");
    await commentOnEnd(page, "The due date", 4, "Check the date");
    await openComments(page);
    const m = await measure(page, "Check the date");
    expect(m.small).toBe("Comment -- Introduction");
    expect(Math.abs(m.quoteLeft - m.itemLeft)).toBeLessThanOrEqual(1);
    expect(m.quoteText).toBe("“date”");
  });

  test("a 400-character quote wraps inside its item, is not cut, and the small line is unchanged", async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await newProject(page, "Comment item long");
    await renameSection(page, "Introduction");
    await commentOnEnd(page, LONG, 400, "A long one");
    for (const size of [{ width: 1600, height: 900 }, { width: 850, height: 600 }]) {
      await page.setViewportSize(size);
      await openComments(page);
      const m = await measure(page, "A long one");
      expect(m.small, `${size.width}`).toBe("Comment -- Introduction");
      expect(m.quoteHeight, `${size.width}: wraps`).toBeGreaterThan(m.lineHeight * 1.5);
      expect(m.quoteRight, `${size.width}: right edge`).toBeLessThanOrEqual(m.itemRight + 0.5);
      expect(Math.abs(m.quoteLeft - m.itemLeft), `${size.width}: left edge`).toBeLessThanOrEqual(1);
      expect(m.scroll, `${size.width}: not cut`).toBeLessThanOrEqual(m.client);
      expect(m.quoteText, `${size.width}: curly quotes`).toBe(`“${LONG}”`);
    }
  });

  test("a task's small line reads Task", async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await newProject(page, "Task item");
    await openComments(page);
    await page.locator(".feature-panel").getByRole("button", { name: "Add task" }).click();
    await page.getByLabel("Note", { exact: true }).fill("Plain task");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(item(page, "Plain task").locator("small")).toHaveText(/^Task -- /);
  });

  test("HS-8 shots: the word and the long quote, light and dark", async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await newProject(page, "Comment item shots");
    await renameSection(page, "Introduction");
    await commentOnEnd(page, "The due date", 4, "Check the date");
    await commentOnEnd(page, " " + LONG, 400, "A long one");
    for (const size of [{ width: 2560, height: 1415 }, { width: 850, height: 600 }]) {
      await page.setViewportSize(size);
      await openComments(page);
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
        for (const note of ["Check the date", "A long one"]) {
          const m = await measure(page, note);
          expect(m.small, `${size.width} ${scheme} ${note}`).toBe("Comment -- Introduction");
          expect(Math.abs(m.quoteLeft - m.itemLeft), `${size.width} ${scheme} ${note}`).toBeLessThanOrEqual(1);
        }
        await page.screenshot({ path: testInfo.outputPath(`hs8-two-comments-${size.width}x${size.height}-${scheme}.png`) });
      }
      await page.emulateMedia({ colorScheme: "light" });
    }
  });
});
