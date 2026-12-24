import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { openProjectWithEntry } from "./layout-helpers";

const LONG_FOLDER = `/${"backup-folder-".repeat(14)}`;

async function openStorage(page: Page, folder: string) {
  await page.addInitScript((value) => {
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "backup.folder": value, "backup.keep": 5 }) }));
  }, folder);
  await openProjectWithEntry(page, "Storage layout");
  await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
  const settings = page.locator(".settings-page");
  await settings.getByRole("tab", { name: "Storage", exact: true }).click();
  await expect(settings.getByRole("heading", { name: "Backups", exact: true })).toBeVisible();
  return settings;
}

async function capture(page: Page, testInfo: TestInfo, width: number, height: number, scheme: "light" | "dark", name: string) {
  await page.emulateMedia({ colorScheme: scheme });
  await page.setViewportSize({ width, height });
  await page.screenshot({ path: testInfo.outputPath(`${name}-${width}x${height}-${scheme}.png`) });
}

test("Storage with no backup folder keeps Choose beside Off and hides the redundant off status", async ({ page }, testInfo) => {
  const settings = await openStorage(page, "");
  for (const scheme of ["light", "dark"] as const) {
    for (const [width, height] of [[2560, 1415], [1240, 840]] as const) {
      await capture(page, testInfo, width, height, scheme, "st11-no-folder");
      const choose = await settings.getByRole("button", { name: "Choose...", exact: true }).boundingBox();
      const backup = await settings.getByRole("button", { name: "Back up now", exact: true }).boundingBox();
      expect(choose && backup, "both backup controls are visible").toBeTruthy();
      expect(Math.abs(choose!.x - backup!.x), "Choose and Back up now share a left edge").toBeLessThanOrEqual(1);
      await expect(settings.getByText("Automatic backups are off.", { exact: true })).toHaveCount(0);
    }
  }
});

test("Storage keeps Choose and a long backup folder inside the narrow settings panel", async ({ page }, testInfo) => {
  const settings = await openStorage(page, LONG_FOLDER);
  for (const scheme of ["light", "dark"] as const) {
    for (const [width, height] of [[862, 682], [850, 600]] as const) {
      await capture(page, testInfo, width, height, scheme, "st11-long-folder");
      const panel = await settings.boundingBox();
      const choose = await settings.getByRole("button", { name: "Choose...", exact: true }).boundingBox();
      const folder = settings.locator("span[title]").filter({ hasText: LONG_FOLDER });
      const folderText = await folder.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const rect = range.getBoundingClientRect();
        return { left: rect.left, right: rect.right };
      });
      expect(panel && choose, "the panel and Choose button are visible").toBeTruthy();
      const turnOff = await settings.getByRole("button", { name: "Turn off", exact: true }).boundingBox();
      expect(turnOff, "Turn off is shown while a folder is set").toBeTruthy();
      expect(turnOff!.height, "a long folder does not break Turn off into two lines").toBeLessThanOrEqual(choose!.height + 1);
      expect(turnOff!.x).toBeGreaterThanOrEqual(choose!.x + choose!.width);
      expect(Math.abs(turnOff!.y - choose!.y), "Choose and Turn off share a line").toBeLessThanOrEqual(1);
      expect(choose!.x).toBeGreaterThanOrEqual(panel!.x);
      expect(choose!.x + choose!.width).toBeLessThanOrEqual(panel!.x + panel!.width + 1);
      expect(folderText.left).toBeGreaterThanOrEqual(panel!.x);
      expect(folderText.right).toBeLessThanOrEqual(panel!.x + panel!.width + 1);
    }
  }
});
