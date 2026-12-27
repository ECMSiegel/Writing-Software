import { expect, type Page } from "@playwright/test";
import { openResearch } from "./research";

/** Gives the saved preview project a source, so that a plain one has the sidebar's Bibliography row; reloads. */
export async function addSource(page: Page) {
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    project.research = { sources: [{ id: "s1", kind: "book", title: "A book", authors: ["A. Writer"] }], notes: [], footnotes: [] };
    localStorage.setItem(key, JSON.stringify(project));
  });
  await page.reload();
}

/** Imports CSL JSON items the way a person does, through the Research panel, which is left open. */
export async function importSources(page: Page, items: object[]) {
  await openResearch(page);
  await page.getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({
    name: "one.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(items)),
  });
  await page.getByRole("button", { name: "Add sources" }).click();
  await expect(page.locator("[data-research-row]")).toHaveCount(items.length);
}
