import { expect, test, type Page } from "@playwright/test";
import { chooseCitationStyle, citeBook } from "./helpers/research";
import { create } from "./pages-helpers";
import { openPreview, savedPdfText } from "./helpers/previewPdf";

// AP-12: a project made from "APA 7 student paper" is an APA project; the sidebar row, the list page and the PDF
// say "References" and show APA citations in the text, numbering only free notes; switching to Chicago gives every
// "Bibliography" label back.

/** Two cited books (Okafor first, Adler second) and one free note, typed in "Introduction"; Research stays open. */
async function writeApaPaper(page: Page) {
  await page.getByRole("button", { name: "Introduction", exact: true }).first().click();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await editor.pressSequentially("Tide pools matter.");
  await citeBook(page, "Tunde Okafor", "Coastal Methods", "2019");
  await expect(editor).toContainText("(Okafor, 2019)", { timeout: 5000 });
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" Kelp shelters fish.");
  await citeBook(page, "Ada Adler", "Kelp Forests", "2021");
  await expect(editor).toContainText("(Adler, 2021)", { timeout: 5000 });
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
  await expect(editor.locator("[data-footnote-id]:not(.cite-inline)")).toHaveText("1");
  return editor;
}

/** An APA paper with that writing in it. */
async function apaPaper(page: Page, title: string) {
  await create(page, title, "APA 7 student paper");
  const editor = await writeApaPaper(page);
  await page.getByRole("button", { name: "Close research" }).click();
  return editor;
}

const side = (page: Page) => page.getByRole("complementary", { name: "Project sidebar" });

test("APA template: References everywhere, APA preview, Chicago gives Bibliography back", async ({ page }) => {
  await create(page, "APA references", "APA 7 student paper");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator('.research-panel [data-fold="citations"]').getByRole("button", { name: "Citation style", exact: true })).toHaveText("APA 7");
  await page.getByRole("button", { name: "Close research" }).click();
  await writeApaPaper(page);
  await page.getByLabel("Footnote 1 text").fill("A free note for this paper.");
  await page.getByRole("button", { name: "Close research" }).click();

  // The sidebar row and the list page say "References", entries in APA order (Adler before Okafor, though Okafor was cited first).
  const sidebarRow = side(page).getByRole("button", { name: "References", exact: true });
  await expect(sidebarRow).toBeVisible();
  await expect(side(page).getByRole("button", { name: "Bibliography", exact: true })).toHaveCount(0);
  await sidebarRow.click();
  await expect(page.getByRole("heading", { name: "References", level: 1 })).toBeVisible();
  const entries = page.locator(".bibliography-entries p, .bibliography-page > p");
  await expect(entries.first()).toContainText("Adler, A.", { timeout: 10000 });
  await expect(entries.nth(1)).toContainText("Okafor, T.");

  // The PDF's text includes both in-line citations and the free note printed with the manuscript.
  await openPreview(page);
  const apaPdf = await savedPdfText(page);
  expect(apaPdf).toContain("(Okafor, 2019)");
  expect(apaPdf).toContain("(Adler, 2021)");
  const noteAt = apaPdf.indexOf("1. A free note for this paper.");
  const referencesAt = apaPdf.indexOf("References");
  expect(noteAt, "the free note is printed in the PDF").toBeGreaterThanOrEqual(0);
  expect(referencesAt, "References follows the note").toBeGreaterThan(noteAt);
  expect(apaPdf).not.toContain("Bibliography");

  // Back to Chicago: every label reads "Bibliography" again.
  await chooseCitationStyle(page, "Chicago");
  await openPreview(page);
  const chicagoPdf = await savedPdfText(page);
  expect(chicagoPdf).toContain("Bibliography");
  expect(chicagoPdf).not.toContain("References");
  expect(chicagoPdf).not.toContain("(Okafor, 2019)");
  await expect(side(page).getByRole("button", { name: "Bibliography", exact: true })).toBeVisible();
  await side(page).getByRole("button", { name: "Bibliography", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Bibliography", level: 1 })).toBeVisible();
});

// RD-8 (ledger RD-h): in Page view an APA project's References page reads as the paper's: a centred bold heading and the
// entries in the editor's typeface. A Chicago project's Bibliography page is unchanged.
test("RD-8: the APA References page has a centred bold heading and the paper's typeface; Chicago is unchanged", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const editor = await apaPaper(page, "APA paper face");
  const editorFont = await editor.locator("p").first().evaluate((el) => getComputedStyle(el).fontFamily);
  await side(page).getByRole("button", { name: "References", exact: true }).click();
  const sheet = page.locator(".bibliography-page.is-page-view");
  await expect(sheet.getByRole("heading", { name: "References", level: 1 })).toBeVisible();
  const h1 = sheet.locator("h1");
  expect(await h1.evaluate((el) => getComputedStyle(el).textAlign)).toBe("center");
  expect(Number(await h1.evaluate((el) => getComputedStyle(el).fontWeight))).toBeGreaterThanOrEqual(700);
  const entry = sheet.locator(".bibliography-entries p").first();
  await expect(entry).toContainText("Adler, A.");
  expect(await entry.evaluate((el) => getComputedStyle(el).fontFamily)).toBe(editorFont);
  await page.locator(".sidebar .entry-main").first().click();
  await chooseCitationStyle(page, "Chicago");
  await side(page).getByRole("button", { name: "Bibliography", exact: true }).click();
  const chicagoH1 = page.locator(".bibliography-page.is-page-view h1");
  await expect(chicagoH1).toHaveText("Bibliography");
  expect(await chicagoH1.evaluate((el) => getComputedStyle(el).textAlign)).not.toBe("center");
});
