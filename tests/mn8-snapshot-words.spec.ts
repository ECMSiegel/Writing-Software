import { expect, test } from "@playwright/test";

// MN-8: one name for snapshots. The panel is "Snapshots & history", its button "Take snapshot", its close
// button "Close snapshots & history"; the dialog the button opens is "Take snapshot" with its "Snapshot name" field.
// Pictures at 2560 x 1415, light and dark. Question: does every word on the panel and the dialog say "snapshot", none "version"?
for (const scheme of ["light", "dark"] as const) {
  test(`MN-8: the panel and the dialog say Take snapshot and Snapshots & history (${scheme}, 2560 x 1415)`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 2560, height: 1415 });
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    await page.getByRole("button", { name: "Start new project" }).click();
    await page.getByRole("button", { name: "Blank", exact: true }).click();
    await page.getByLabel("Project title").fill("Snapshot words");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();

    await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
    const panel = page.locator(".versions");
    await expect(panel.getByRole("heading", { name: "Snapshots & history", exact: true })).toBeVisible();
    await expect(panel.getByText("Take a snapshot before taking a new direction.", { exact: true })).toBeVisible();
    await expect(panel).not.toContainText(/version/i);
    await page.mouse.move(5, 5);
    await page.screenshot({ path: testInfo.outputPath(`mn8-panel-${scheme}-2560x1415.png`) });

    await panel.getByRole("button", { name: "Take snapshot", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Take snapshot" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Snapshot name")).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`mn8-dialog-${scheme}-2560x1415.png`) });
    await dialog.getByLabel("Snapshot name").fill("First draft");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(panel.getByRole("button", { name: /First draft/ })).toBeVisible();

    await panel.getByRole("button", { name: "Close snapshots & history", exact: true }).click();
    await expect(panel).toHaveCount(0);
  });
}
