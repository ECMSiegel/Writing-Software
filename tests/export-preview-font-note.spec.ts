import { expect, test, type Locator, type Page } from "@playwright/test";
import { exportBox, openExportBox } from "./look-surfaces/I1";
import { create } from "./pages-helpers";

const NOTE = "The PDF will use Times New Roman (as Tinos) instead: this browser cannot read installed fonts; add the font with Add font...";
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true }).first();
const preview = (page: Page) => page.getByRole("dialog", { name: "PDF preview" });
const pages = (win: Locator) => win.locator(".preview-pages");

async function seed(page: Page, font: string) {
  await create(page, `Font note ${font}`);
  await page.evaluate((typeface) => {
    const key = Object.keys(localStorage).find((item) => item.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    project.documentSettings = { ...project.documentSettings, font: typeface };
    const entry = project.entries.filter((item: { kind: string }) => item.kind === "section").at(-1);
    const content = Array.from({ length: 12 }, (_, index) => [
      { type: "paragraph", content: [{ type: "text", text: `The words of page ${index + 1}.` }] },
      ...(index < 11 ? [{ type: "pageBreak" }] : []),
    ]).flat();
    entry.content = { type: "doc", content };
    entry.text = content.map((block: { content?: { text?: string }[] }) => block.content?.map((part) => part.text ?? "").join("") ?? "").join("\n");
    localStorage.setItem(key, JSON.stringify(project));
    localStorage.setItem("folio.lastProject", project.id);
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("personal-word.prose-check", "false");
  }, font);
  await page.reload();
  await expect(editor(page)).toBeVisible();
}

async function openPreview(page: Page) {
  await openExportBox(page);
  await exportBox(page).getByRole("menuitem", { name: "Preview PDF" }).click();
  const win = preview(page);
  await expect(win).toBeVisible();
  await expect(pages(win).locator("canvas").first()).toBeVisible({ timeout: 90_000 });
  return win;
}

test("export-preview-font-note: Futura shows which face the browser PDF will use", async ({ page }, testInfo) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 850, height: 600 });
  await seed(page, "Futura");
  const win = await openPreview(page);
  const note = win.locator("p.quiet-note").filter({ hasText: "The PDF will use" });
  await expect(note).toHaveText(NOTE);

  const noteBox = await note.boundingBox();
  const frame = await win.boundingBox();
  const pageBox = await pages(win).boundingBox();
  expect(noteBox && frame && pageBox).toBeTruthy();
  expect(noteBox!.x).toBeGreaterThanOrEqual(frame!.x);
  expect(noteBox!.y).toBeGreaterThanOrEqual(frame!.y);
  expect(noteBox!.x + noteBox!.width).toBeLessThanOrEqual(frame!.x + frame!.width);
  expect(noteBox!.y + noteBox!.height).toBeLessThanOrEqual(pageBox!.y);
  const scroll = pages(win);
  const before = await scroll.evaluate((element) => element.scrollTop);
  await scroll.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  expect(await scroll.evaluate((element) => element.scrollTop)).toBeGreaterThan(before);

  for (const [width, height] of [[1440, 900], [850, 600]] as const) {
    for (const scheme of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: scheme });
      const noteBoxAtSize = await note.boundingBox();
      const pageBoxAtSize = await pages(win).boundingBox();
      expect(
        await note.isVisible() && !!noteBoxAtSize && !!pageBoxAtSize && noteBoxAtSize.y + noteBoxAtSize.height <= pageBoxAtSize.y,
        "the note stays visible above the pages",
      ).toBe(true);
      await expect(note).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath(`g7-${width}x${height}-${scheme}.png`),
        animations: "disabled",
      });
    }
  }
});

test("export-preview-font-note: serif has no fallback note", async ({ page }) => {
  await page.setViewportSize({ width: 850, height: 600 });
  await seed(page, "serif");
  const win = await openPreview(page);
  await expect(win.locator(".preview-notes")).toHaveClass(/visually-hidden/);
  await expect(win.locator(".preview-notes")).not.toContainText("The PDF will use");
});
