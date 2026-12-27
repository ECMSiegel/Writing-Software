import { expect, type Page } from "@playwright/test";
import { openResearch } from "./research";
import { showTuckedSidebar } from "./settings";

const pdfBytes = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n", "ascii");

/** A new section by the sidebar's button (shown first if the sidebar is tucked); waits until it is the open one. */
export async function addSection(page: Page, title: string) {
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(mainRow(page, "manuscript", title)).toBeVisible();
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText(title);
}

/** Adds a section "Two" and opens it beside "Opening". */
export async function openTwoSections(page: Page) {
  await addSection(page, "Two");
  await row(page, "Opening").click();
  await row(page, "Two").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
}

export async function addFragment(page: Page, title: string) {
  await page.locator('[data-group="fragments"] .group-heading').hover();
  await page.getByRole("button", { name: "New fragment", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(mainRow(page, "fragments", title)).toBeVisible();
}

/** Sources (Alpha, then Beta; Alpha gets a PDF) and notes (Note one, Note two), made through the Research panel. */
export async function seedResearch(page: Page, { sources = 2, notes = 2 } = {}) {
  await openResearch(page);
  await page.getByLabel("Zotero CSL JSON file").setInputFiles({
    name: "sources.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify([
        { type: "book", title: "Alpha source", author: [{ given: "Ann", family: "Ames" }], issued: { "date-parts": [[2020]] } },
        { type: "book", title: "Beta source", author: [{ given: "Bo", family: "Barr" }], issued: { "date-parts": [[2021]] } },
      ].slice(0, sources)),
    ),
  });
  await page.getByRole("button", { name: "Add sources", exact: true }).click();
  const alpha = page.locator(".source-item").filter({ hasText: "Alpha source" });
  const toggle = alpha.locator(".source-toggle");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await alpha.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: "alpha.pdf",
    mimeType: "application/pdf",
    buffer: pdfBytes,
  });
  // The notes are added only once the attach is in the project (a note written before it can overwrite it).
  await expect(alpha.locator(".source-pdf-name")).toHaveText("alpha.pdf");
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  for (const text of ["Note one", "Note two"].slice(0, notes)) {
    await page.getByRole("button", { name: "Add note", exact: true }).click();
    await page.locator(".note-item textarea").last().fill(text);
  }
  // Bibliography, the sources, the PDF and the notes.
  await expect(page.locator('.sidebar [data-group="research"] .entry-row')).toHaveCount(sources + notes + 2);
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
}

/** A sidebar row by the start of its title. */
export const row = (page: Page, title: string) =>
  page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title) });
export const mainRow = (page: Page, group: string, text: string) =>
  page.locator(`[data-group="${group}"] .entry-main`).filter({ hasText: text }).first();
export const heading = (page: Page, group: string) => page.locator(`.sidebar-groups [data-group="${group}"] .group-title`);
export const rowTitles = (page: Page, group: string) =>
  page.locator(`[data-group="${group}"] .entry-row .entry-main > span`).allTextContents();
export const groupNames = (page: Page) =>
  page.locator(".sidebar-groups > .sidebar-group").evaluateAll((els) => els.map((el) => el.getAttribute("data-group")));
export const status = (page: Page) => page.locator('.sidebar [role="status"]');
