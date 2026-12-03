import { expect, test, type Page } from "@playwright/test";

// MY45w wiring C: deleting a selection of sections is one snapshot and one Undo (the sidebar's own spec holds the selection cases).
async function createProject(page: Page, title: string) {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}
async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(row(page, title)).toBeVisible();
}
const row = (page: Page, title: string) => page.locator('[data-group="manuscript"] .entry-row').filter({ hasText: title });

test("deleting two selected sections takes one snapshot, keeps a remaining section open, and one Undo restores both", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await createProject(page, "Multi delete wiring");
  await addSection(page, "Second section");
  await addSection(page, "Third section");
  // The newest section is open; select the first two and delete them.
  await row(page, "Opening").locator(".entry-main").click();
  await row(page, "Second section").locator(".entry-main").click({ modifiers: ["Shift"] });
  await row(page, "Second section").getByRole("button", { name: "More actions for Second section" }).click();
  await page.getByRole("menuitem", { name: "Delete 2 sections" }).click();
  await expect(row(page, "Opening")).toHaveCount(0);
  await expect(row(page, "Second section")).toHaveCount(0);
  await expect(row(page, "Third section")).toHaveCount(1);
  await expect(page.locator(".notice")).toContainText("Deleted 2 sections");
  // The editor is on the surviving section, not an empty page for a deleted one.
  await expect(row(page, "Third section")).toHaveClass(/selected/);
  await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();
  await expect(row(page, "Opening")).toHaveCount(1);
  await expect(row(page, "Second section")).toHaveCount(1);
  await expect(row(page, "Third section")).toHaveCount(1);
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await expect(page.locator(".versions").getByRole("button", { name: /Before deleting 2 sections/ })).toHaveCount(1);
});
