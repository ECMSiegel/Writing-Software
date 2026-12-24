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

test("Turn off stops the backups, and the row reads Off", async ({ page }) => {
  await openProjectWithEntry(page, "Backup off");
  await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
  const settings = page.locator(".settings-page");
  await settings.getByRole("tab", { name: "Storage", exact: true }).click();
  const row = settings.locator('[data-setting="backup.folder"]');
  const turnOff = row.getByRole("button", { name: "Turn off", exact: true });
  await expect(turnOff).toHaveCount(0); // nothing to turn off before a folder is set

  page.once("dialog", (dialog) => void dialog.accept("/Chosen folder"));
  await row.getByRole("button", { name: "Choose...", exact: true }).click();
  await expect(row.getByText("/Chosen folder", { exact: true })).toBeVisible();

  await turnOff.focus();
  await page.keyboard.press("Enter");
  await expect(row.getByText("Off", { exact: true })).toBeVisible();
  await expect(turnOff).toHaveCount(0);
  // The button took itself away: the keyboard is left on its neighbour, not on the page.
  await expect(row.getByRole("button", { name: "Choose...", exact: true })).toBeFocused();
  await expect(row.getByText("Backup folder selected.")).toHaveCount(0);
  await expect(row.getByRole("button", { name: "Back up now", exact: true })).toBeDisabled();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"));
  expect(Object.hasOwn(stored, "backup.folder"), "turned off is stored, not forgotten").toBe(true);
  expect(stored["backup.folder"]).toBe("");
});
