import type { Page } from "@playwright/test";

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
