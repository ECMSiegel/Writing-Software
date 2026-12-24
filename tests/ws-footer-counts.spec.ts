import { expect, test, type Locator } from "@playwright/test";
import { create } from "./pages-helpers";
import { goToComments } from "./helpers/goToComments";
import { seedComments } from "./helpers/commentFixtures";

const manuscript = Array.from({ length: 107 }, (_, i) => `word${i}`).join(" ");

async function expectNoSectionCounts(footer: Locator) {
  await expect(footer).not.toContainText(/\b(?:words?|characters?|selected|min read)\b/i);
  await expect(footer.locator(".pane-footer-words")).toHaveCount(0);
}

test("section counts stay with sections, Read and non-section pages use their own rule", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await create(page, "Footer counts");
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true }).first();
  await editor.fill(manuscript);
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  const footer = page.locator(".pane-footer");
  await expect(footer).toContainText("107 words");

  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("A useful book");
  await page.getByLabel("Authors", { exact: true }).fill("A. Writer");
  await page.getByLabel("Year", { exact: true }).fill("2024");
  await page.getByRole("button", { name: "Cite here", exact: true }).click();
  await editor.fill(manuscript);
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await page.getByRole("complementary", { name: "Project sidebar" }).getByRole("button", { name: "Bibliography", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Bibliography", level: 1 })).toBeVisible();
  await expectNoSectionCounts(footer);
  await page.screenshot({ path: testInfo.outputPath("bibliography-2560-light.png") });

  await page.setViewportSize({ width: 1240, height: 840 });
  await page.screenshot({ path: testInfo.outputPath("bibliography-1240-light.png") });
  await goToComments(page);
  await expect(page.getByRole("heading", { name: "Comments", exact: true })).toBeVisible();
  await expectNoSectionCounts(footer);

  await page.getByRole("button", { name: "Opening", exact: true }).click();
  await expect(editor).toContainText("word0");
  await expect(footer).toContainText("107 words");
  await page.screenshot({ path: testInfo.outputPath("section-1240-light.png") });
  await page.setViewportSize({ width: 2560, height: 1415 });
  await page.screenshot({ path: testInfo.outputPath("section-2560-light.png") });

  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill("Count snapshot");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name: /Count snapshot/ }).click();
  await expect(page.locator(".version-pages")).toBeVisible();
  await expectNoSectionCounts(footer);
});

// C13: the count of the viewed section's unticked comments, only while comment view is on.
test("the footer counts the comments of the section on screen while comment view is on", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  const ids = await seedComments(page);
  const footer = page.locator(".pane-footer.bar");
  const count = footer.getByText(/^\d+ comments? here$/);
  await expect(footer).toContainText("words");
  await expect(count).toHaveCount(0);
  await page.keyboard.press("Alt+Shift+Meta+m");
  await expect(count).toHaveText("4 comments here"); // not the ticked one, nor those of deleted sections
  const tick = page.locator(`.comment-layer > article[data-comment="${ids.attached}"]`).getByRole("checkbox", { name: "Mark as done" });
  await tick.click();
  await expect(count).toHaveText("3 comments here");
  // Another section with none: nothing is said, not "0 comments here".
  await page.locator(".sidebar").getByRole("button", { name: "Section 2", exact: true }).click();
  await expect(count).toHaveCount(0);
  await page.locator(".sidebar").getByRole("button", { name: "Section 1", exact: true }).click();
  await expect(count).toHaveText("3 comments here");
  await page.keyboard.press("Alt+Shift+Meta+m");
  await expect(count).toHaveCount(0);
});

test("one comment is said in the singular", async ({ page }) => {
  await seedComments(page, ["attached"]);
  await page.keyboard.press("Alt+Shift+Meta+m");
  await expect(page.locator(".pane-footer.bar").getByText("1 comment here", { exact: true })).toBeVisible();
});
