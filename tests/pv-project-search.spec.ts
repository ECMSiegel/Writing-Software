import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { addSource, READER_FILES, storedRaw } from "./helpers/pdf";
import { tabKey } from "./helpers/tab";
import { create } from "./pages-helpers";

// PV-13: "Search all PDFs" in the PDFs tab of the Research panel.
// Test PDFs are made here with pdf-lib; no file in the repository and none of the owner's PDFs.

const PHRASE = "archive is open to all";
const SMITH = [["Opening page of the book."], ["The archive is open to all scholars who ask.", "A second line."], ["Closing page."]];
const JONES = [["Another book: the archive is open to all, it says."], ["Nothing else."]];
const LOOSE = [["A loose paper with nothing to find."]];

/** Waits until the project is saved with the sources and standalone PDFs, reloads to the Projects page, optionally edits the stored research, and opens the project at the PDFs tab. */
async function reopen(page: Page, title: string, counts: { sources: number; pdfs: number }, edit?: { duplicateFirst?: number; ghost?: boolean }) {
  await expect
    .poll(async () => {
      const research = JSON.parse((await storedRaw(page)) ?? "{}").research ?? {};
      const sources: { pdf?: unknown }[] = research.sources ?? [];
      return sources.length === counts.sources && sources.every((s) => s.pdf) && (research.pdfs ?? []).length === counts.pdfs;
    })
    .toBe(true);
  await page.reload();
  await expect(page.getByText(title).first()).toBeVisible();
  if (edit) {
    await page.evaluate((edit) => {
      const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."))!;
      const project = JSON.parse(localStorage.getItem(key)!);
      const sources = project.research.sources;
      for (let i = 0; i < (edit.duplicateFirst ?? 0); i++) sources.push({ ...sources[0], id: `copy-${i}`, title: `Copy ${i}` });
      if (edit.ghost) sources.push({ id: "ghost", kind: "book", title: "Ghost", authors: ["Ghost"], year: "2020", pdf: { assetId: "f".repeat(64), name: "ghost.pdf", byteLength: 10 } });
      localStorage.setItem(key, JSON.stringify(project));
    }, edit);
    await page.reload();
  }
  await page.getByText(title).first().click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await tab(page).click();
}

const tab = (page: Page) => page.getByRole("navigation", { name: "Research sections" }).getByRole("button", { name: "PDFs", exact: true });
const box = (page: Page) => page.getByRole("textbox", { name: "Search all PDFs" });
const groups = (page: Page) => page.locator("[data-search-group]");

/** Smith and Jones carry the phrase; a standalone loose paper does not. */
async function threePdfs(page: Page, title: string, edit?: { duplicateFirst?: number; ghost?: boolean }, counts = { sources: 2, pdfs: 1 }) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await create(page, title);
  await addSource(page, "Smith book", "Smith", "smith.pdf", await textPdf(SMITH));
  await addSource(page, "Jones book", "Jones", "jones.pdf", await textPdf(JONES));
  await page.locator('input[type="file"][aria-label="PDF file"]').setInputFiles({ name: "loose.pdf", mimeType: "application/pdf", buffer: Buffer.from(await textPdf(LOOSE)) });
  await expect(page.locator(".pdf-item").filter({ hasText: "loose.pdf" })).toBeVisible();
  await reopen(page, title, counts, edit);
}

test("(a) a phrase lists the PDFs that have it, with the printed page and a snippet", async ({ page }) => {
  await threePdfs(page, "Search a");
  await box(page).fill(PHRASE);
  await box(page).press("Enter");
  await expect(groups(page)).toHaveCount(2);
  await expect(groups(page).nth(0)).toContainText("smith.pdf");
  await expect(groups(page).nth(0)).toContainText("Page 2 -- ");
  await expect(groups(page).nth(0)).toContainText("The archive is open to all scholars who ask.");
  await expect(groups(page).nth(1)).toContainText("jones.pdf");
  await expect(groups(page).nth(1)).toContainText("Page 1 -- ");
  // A result row is a layout primitive, not a bulleted list item.
  expect(await groups(page).nth(0).locator("li").first().evaluate((el) => getComputedStyle(el).display)).not.toBe("list-item");
});

test("(b) clicking a result opens that PDF beside the editor at the hit", async ({ page }) => {
  await threePdfs(page, "Search b");
  await box(page).fill(PHRASE);
  await box(page).press("Enter");
  await groups(page).nth(0).getByRole("button").first().click();
  await expect(page.locator('[role="region"][aria-label="PDF: smith.pdf"]')).toBeVisible();
  await expect(page.locator('.pdf-page[data-page-index="1"] [data-hit-current]')).toHaveCount(1);
});

test("(c) Cancel stops a search of 12 PDFs", async ({ page }) => {
  await threePdfs(page, "Search c", { duplicateFirst: 9 });
  await page.route(READER_FILES, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 4000));
    await route.continue().catch(() => undefined);
  });
  await box(page).fill(PHRASE);
  await box(page).press("Enter");
  await expect(page.getByText("Searching 1 of 12 PDFs")).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByText(/Searching \d+ of \d+ PDFs/)).toHaveCount(0);
  await expect(groups(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Search", exact: true })).toBeEnabled();
});

test("(d) a PDF that is not stored is listed and the rest is still searched", async ({ page }) => {
  await threePdfs(page, "Search d", { ghost: true });
  await box(page).fill(PHRASE);
  await box(page).press("Enter");
  await expect(groups(page).filter({ hasText: "smith.pdf" })).toHaveCount(1);
  await expect(groups(page).filter({ hasText: "ghost.pdf -- not stored" })).toHaveCount(1);
});

test("(e) keyboard only: Tab to the box, type, Enter, Tab to a result, Enter", async ({ page }) => {
  await threePdfs(page, "Search e");
  // The Sources tab's line rail lasts one frame longer: a Tab pressed at once would land on it.
  await expect(page.locator(".research-rail")).toHaveCount(0);
  await tab(page).focus();
  await page.keyboard.press(tabKey(page));
  await expect(box(page)).toBeFocused();
  await page.keyboard.type(PHRASE);
  await page.keyboard.press("Enter");
  await expect(groups(page)).toHaveCount(2);
  for (let i = 0; i < 4 && !(await page.evaluate(() => !!document.activeElement?.closest("[data-search-group]"))); i++) await page.keyboard.press(tabKey(page));
  await expect(groups(page).nth(0).getByRole("button").first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator('[role="region"][aria-label="PDF: smith.pdf"]')).toBeVisible();
});

test("(f) a phrase that is in no PDF says No matches", async ({ page }) => {
  await threePdfs(page, "Search f");
  await box(page).fill("a blue submarine");
  await box(page).press("Enter");
  await expect(page.getByText("No matches", { exact: true })).toBeVisible();
  await expect(groups(page)).toHaveCount(0);
});
