import { expect, test, type Locator } from "@playwright/test";
import { create } from "./pages-helpers";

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
  await page.getByRole("button", { name: "Comments", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Comments", exact: true })).toBeVisible();
  await expectNoSectionCounts(footer);

  await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
  await expect(page.locator(".manuscript-read")).toBeVisible();
  await expect(footer).toContainText("107 words");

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
