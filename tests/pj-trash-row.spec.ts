import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// PJ-3: the "Recently deleted (N)" line starts on the list's left edge and sits one step (24 px)
// under the last search result.

async function seed(page: Page) {
  await create(page, "Harbour notes");
  await page.getByRole("textbox", { name: "Writing editor" }).fill("The harbour at dusk.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Other work");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.locator(".project-row").filter({ has: page.getByRole("button", { name: "Other work", exact: true }) }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to Recently deleted", exact: true }).click();
  await expect(page.getByRole("button", { name: /Recently deleted \(1\)/ })).toBeVisible();
}

const box = async (page: Page, selector: string) => {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`no box for ${selector}`);
  return b;
};

for (const size of [{ width: 2560, height: 1415 }, { width: 1240, height: 840 }]) {
  test(`Recently deleted lines up with the list and has room above it at ${size.width}`, async ({ page }, testInfo) => {
    await page.setViewportSize(size);
    await seed(page);
    const row = page.getByRole("button", { name: /Recently deleted \(1\)/ });

    // No search: the line starts on the list's left edge.
    expect(Math.abs((await row.boundingBox())!.x - (await box(page, ".outline")).x)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath(`no-search-${size.width}.png`) });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.screenshot({ path: testInfo.outputPath(`no-search-${size.width}-dark.png`) });
    await page.emulateMedia({ colorScheme: "light" });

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
    await page.screenshot({ path: testInfo.outputPath(`search-${size.width}.png`) });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.screenshot({ path: testInfo.outputPath(`search-${size.width}-dark.png`) });
  });
}
