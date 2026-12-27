import { expect, test } from "@playwright/test";
import { create } from "./pages-helpers";

// PJ-4: the first result group sits close under the toolbar, and Recently deleted still keeps its room (PJ-3).

for (const size of [{ width: 2560, height: 1415 }, { width: 1240, height: 840 }]) {
  test(`the first group is within 72 px of the toolbar at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size);
    await create(page, "Harbour notes");
    await page.getByRole("textbox", { name: "Writing editor" }).fill("A lantern was lit.");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await page.getByRole("button", { name: "Start new project" }).click();
    await page.getByRole("button", { name: "Blank", exact: true }).click();
    await page.getByLabel("Project title").fill("Other work");
    await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await page.locator(".project-row").filter({ has: page.getByRole("button", { name: "Other work", exact: true }) }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Move to Recently deleted", exact: true }).click();
    const trash = page.getByRole("button", { name: /Recently deleted \(1\)/ });
    await expect(trash).toBeVisible();

    await page.getByRole("button", { name: "Search projects", exact: true }).click();
    await page.getByRole("searchbox", { name: "Filter projects by title" }).fill("lantern");
    const results = page.getByRole("region", { name: "In the text" });
    await expect(results.locator(".search-result").first()).toBeVisible();
    await expect(results.getByText("Searching…")).toHaveCount(0);

    const toolbar = (await page.locator(".library-toolbar").boundingBox())!;
    const heading = (await page.getByRole("heading", { name: "In the text" }).boundingBox())!;
    expect(heading.y - (toolbar.y + toolbar.height)).toBeLessThanOrEqual(72);

    const last = (await results.locator(".search-result").last().boundingBox())!;
    const row = (await trash.boundingBox())!;
    expect(row.y - (last.y + last.height)).toBeGreaterThanOrEqual(24);
  });
}
