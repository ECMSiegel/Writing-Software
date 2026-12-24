import { test, expect } from "@playwright/test";
import { chooseSetup, closeDocumentSetup, openDocumentSetup, setupRow } from "./helpers/documentSetup";

test.use({ viewport: { width: 1280, height: 800 } });

test("Document setup: page numbers toggle and Top centre position persist", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("HS8 numbers");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("toolbar", { name: "Formatting" })).toBeVisible();

  await openDocumentSetup(page, "page-numbers");
  const checkbox = setupRow(page, "pageNumbers").getByRole("checkbox");
  await expect(checkbox).toBeChecked();
  // Off hides the position; on shows it again.
  await checkbox.uncheck();
  await expect(setupRow(page, "pageNumberPosition")).toHaveCount(0);
  await checkbox.check();
  await chooseSetup(page, "pageNumberPosition", "Top centre");
  await closeDocumentSetup(page);

  await openDocumentSetup(page, "page-numbers");
  await expect(setupRow(page, "pageNumberPosition").getByRole("button")).toContainText("Top centre");
});
