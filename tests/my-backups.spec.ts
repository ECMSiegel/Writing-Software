import { test, expect } from "@playwright/test";
import { openProjectWithEntry } from "./layout-helpers";

test.use({ viewport: { width: 1440, height: 900 } });
const SHOTS = process.env.MY_SHOTS ? "my32-shots" : "";

for (const scheme of ["light", "dark"] as const) {
  test(`Storage backup controls fit the ${scheme} appearance`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.addInitScript(() => {
      localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "backup.folder": "/Backups", "backup.keep": 5 }) }));
    });
    await openProjectWithEntry(page, `Backup ${scheme}`);

    await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
    const settings = page.locator(".settings-page");
    await settings.getByRole("tab", { name: "Storage", exact: true }).click();
    const backups = settings.getByRole("heading", { name: "Backups", exact: true });
    await expect(backups).toBeVisible();
    await expect(settings.getByText("/Backups", { exact: true })).toBeVisible();
    const action = settings.getByRole("button", { name: "Back up now", exact: true });
    await expect(action).toBeEnabled();
    await expect(settings.getByRole("button", { name: "Show in Finder", exact: true })).toBeEnabled();
    const restore = settings.getByRole("button", { name: "Restore from a backup...", exact: true });
    await expect(restore).toBeVisible();
    await expect(restore).toBeDisabled();
    if (SHOTS) await page.screenshot({ path: testInfo.outputPath(`${SHOTS}/storage-${scheme}.png`) });

    await action.click();
    await expect(settings.getByRole("status").filter({ hasText: "Backup created." })).toBeVisible();
  });
}
