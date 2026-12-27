import { test, expect } from "@playwright/test";
import { allPainted, insertImage, png } from "./helpers/docImages";
import { create } from "./pages-helpers";
import { addSection, row } from "./helpers/sidebar";

// CB-2 (T650): closing one split pane must leave the other pane's pictures showing. CB-1 removed
// the per-pane clean-up that cleared the shared picture resolver; this guards both panes.

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
});

test("closing the left split pane leaves the other pane's picture showing", async ({ page }) => {
  await create(page, "Split left");
  await addSection(page, "One");
  await addSection(page, "Two");
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await row(page, "One").click();
  await editor.click();
  await page.keyboard.type("Words one.");
  await insertImage(page, "red.png", await png(page, "#c00", 40, 30), "Red picture");
  await expect(page.locator("figure.doc-image")).toHaveCount(1);
  await row(page, "Two").click();
  await editor.click();
  await page.keyboard.type("Words two.");
  await insertImage(page, "blue.jpg", await png(page, "#00c", 50, 20, "image/jpeg"), "Blue picture");
  await expect(page.locator("figure.doc-image")).toHaveCount(1);
  await expect(page.locator(".save-status")).toHaveText("Saved");

  await row(page, "One").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await allPainted(page, "both panes open", 2);

  await page.getByRole("button", { name: "Close left pane" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(1);
  await allPainted(page, "close the left pane", 1);
  expect(await page.locator("figure.doc-image img").getAttribute("src")).toBeTruthy();
});
