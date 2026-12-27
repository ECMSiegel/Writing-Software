import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { addProject, addText } from "./helpers/projectsSearch";

// PJ-3: the "Recently deleted (N)" line starts on the list's left edge and sits one step (24 px)
// under the last search result.

async function seed(page: Page) {
  await create(page, "Harbour notes");
  await addText(page, "The harbour at dusk.");
  await addProject(page, "Other work", "");
  await page.locator(".project-row").filter({ has: page.getByRole("button", { name: "Other work", exact: true }) }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to Recently deleted", exact: true }).click();
  await expect(page.getByRole("button", { name: /Recently deleted \(1\)/ })).toBeVisible();
}

const box = async (page: Page, selector: string) => {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`no box for ${selector}`);
  return b;
};

for (const size of [{ width: 1240, height: 840 }]) {
  test(`Recently deleted lines up with the list and has room above it at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size);
    await seed(page);
    const row = page.getByRole("button", { name: /Recently deleted \(1\)/ });

    // No search: the line starts on the list's left edge.
    expect(Math.abs((await row.boundingBox())!.x - (await box(page, ".outline")).x)).toBeLessThanOrEqual(1);

    // Search for a word held only in a project's text.
    await page.getByRole("button", { name: "Search projects", exact: true }).click();
    await page.getByRole("searchbox", { name: "Filter projects by title" }).fill("harbour");
    const results = page.getByRole("region", { name: "In the text" });
    await expect(results.locator(".search-result").first()).toBeVisible();
    await expect(results.getByText("Searching…")).toHaveCount(0);

    const rowBox = (await row.boundingBox())!;
    expect(Math.abs(rowBox.x - (await box(page, ".outline")).x)).toBeLessThanOrEqual(1);
    const last = (await results.locator(".search-result").last().boundingBox())!;
    expect(rowBox.y - (last.y + last.height)).toBeGreaterThanOrEqual(24);
  });
}
