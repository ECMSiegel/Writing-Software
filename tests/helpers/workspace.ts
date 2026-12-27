// Shared by the window-fit specs (ws-fit, ws-fit-label, ws-narrow-split).
import { expect, type Page } from "@playwright/test";
import { textPdf } from "../../src/research/pdf/testPdfs";
import { create } from "../pages-helpers";

/** A new Blank project with its page drawn. */
export async function createProject(page: Page, title: string) {
  await create(page, title);
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
  await expect(page.locator(".editor-paper").first()).toBeVisible();
}

export async function openResearch(page: Page) {
  // A tucked sidebar (narrow windows) is shown from its edge first, as a writer would.
  if (await page.locator(".sidebar-shell.is-overlay").count()) {
    await page.getByRole("button", { name: "Show sidebar" }).click();
    await expect(page.locator(".sidebar")).toBeVisible();
  }
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-aside")).toBeVisible();
}

/** A source with a one-page PDF, added in the open Research panel. */
export async function addPdfSource(page: Page, title: string) {
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Authors", { exact: true }).fill("Ana Brook");
  await page.getByLabel("Year", { exact: true }).fill("2019");
  const source = page.locator(".source-item").filter({ hasText: title });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: title.toLowerCase().replace(/\W+/g, "-") + ".pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await textPdf([["A page of " + title]])),
  });
  await expect(source.locator(".source-pdf-field")).toContainText(".pdf");
}

/** "Open beside" on a source's PDF in the Research panel. */
export async function openPdfFromPanel(page: Page, title: string) {
  const source = page.locator(".source-item").filter({ hasText: title });
  // Only one source's form is open at a time: open this one first.
  const toggle = source.locator("button.source-toggle");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await source.locator("details.source-more").evaluate((el) => ((el as HTMLDetailsElement).open = true));
  await source.getByRole("button", { name: "Open beside" }).click();
  await expect(page.locator(`[role="region"][aria-label^="PDF: "]`).first()).toBeVisible();
}
