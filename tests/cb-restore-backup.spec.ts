import { expect, test } from "@playwright/test";
import { openProjectWithEntry } from "./layout-helpers";

// CB-18: Restore from a backup. In the browser preview it is off, like any action that needs the Mac app.
// Isolated browser storage only; the real folder chooser and the restore itself are Mac-only checks.

test.use({ viewport: { width: 1440, height: 900 } });

for (const scheme of ["light", "dark"] as const) {
  test(`Storage: Restore from a backup is disabled in the preview and says why (${scheme})`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.addInitScript(() => {
      localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "backup.folder": "/Backups", "backup.keep": 5 }) }));
    });
    await openProjectWithEntry(page, `Restore ${scheme}`);
    await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
    const settings = page.locator(".settings-page");
    await settings.getByRole("tab", { name: "Storage", exact: true }).click();
    const button = settings.getByRole("button", { name: "Restore from a backup...", exact: true });
    await expect(button).toBeVisible();
    await expect(button).toBeDisabled();
    await expect(button).toHaveAttribute("title", "Restore needs the Mac app.");
    await page.screenshot({ path: testInfo.outputPath(`restore-storage-${scheme}.png`) });
    for (const width of [900, 1280, 1600]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(button).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`restore-storage-${scheme}-${width}.png`) });
    }
  });
}

test("the command palette does not offer Restore from a backup in the preview", async ({ page }) => {
  await openProjectWithEntry(page, "Restore palette");
  await page.keyboard.press("Meta+Shift+p");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(palette).toBeVisible();
  await palette.getByRole("combobox").or(palette.locator("input")).first().fill("Restore");
  await expect(palette.getByRole("option", { name: /Restore from a backup/ })).toHaveCount(0);
});
