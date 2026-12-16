import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// PJ-6: nothing found shows exactly one message; the old second lines never appear anywhere.

async function seed(page: Page) {
  await create(page, "Harbour notes");
  await page.getByRole("textbox", { name: "Writing editor" }).fill("A lantern was lit.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Projects", exact: true }).click();
}

const search = async (page: Page, word: string) => {
  const button = page.getByRole("button", { name: "Search projects", exact: true });
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  await page.getByRole("searchbox", { name: "Filter projects by title" }).fill(word);
};

test("nothing found shows one message and none of the old empty lines", async ({ page }) => {
  await seed(page);
  await search(page, "zzzzz");
  await expect(page.getByText("No matches in project names or text.")).toHaveCount(1);
  await expect(page.getByText("Searching…")).toHaveCount(0);
  for (const text of ["No results found.", "No matching text.", "No matching projects."])
    await expect(page.getByText(text)).toHaveCount(0);
  await expect(page.locator(".search-result")).toHaveCount(0);
});

test("a search that finds text shows no empty line at all", async ({ page }) => {
  await seed(page);
  await search(page, "lantern");
  await expect(page.locator(".search-result")).toHaveCount(1);
  for (const text of ["No matches in project names or text.", "No results found.", "No matching text."])
    await expect(page.getByText(text)).toHaveCount(0);
});
