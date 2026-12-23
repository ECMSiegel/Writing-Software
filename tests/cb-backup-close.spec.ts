import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// CB-3: closing the front tab makes one backup, not two. The preview's backup never fails, so the
// test counts the "backup made" event. Isolated browser storage only.

const made = (page: Page) => page.evaluate(() => (window as unknown as { __made: number }).__made);

async function setUp(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "backup.folder": "/Backups", "backup.keep": 5 }) }));
    (window as unknown as { __made: number }).__made = 0;
    window.addEventListener("personal-word:backup-made", () => { (window as unknown as { __made: number }).__made += 1; });
  });
  await create(page, "Close backup one");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Close backup two");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
  await expect(page.locator(".project-tab")).toHaveCount(2);
  // The opening backups: one per project.
  await expect.poll(() => made(page)).toBe(2);
  await page.waitForTimeout(1000);
}

test("closing the front tab makes exactly one backup", async ({ page }) => {
  await setUp(page);
  const before = await made(page);
  await page.getByRole("button", { name: "Close Close backup two" }).click();
  await page.waitForTimeout(2000);
  expect(await made(page)).toBe(before + 1);
});

test("a project closed, reopened after the window and closed again is backed up again", async ({ page }) => {
  await setUp(page);
  const before = await made(page);
  await page.getByRole("button", { name: "Close Close backup two" }).click();
  await page.waitForTimeout(2000);
  expect(await made(page)).toBe(before + 1);
  await page.waitForTimeout(6000);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Close backup two", exact: true }).first().click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
  await page.waitForTimeout(1000);
  const reopened = await made(page);
  await page.getByRole("button", { name: "Close Close backup two" }).click();
  await page.waitForTimeout(2000);
  expect(await made(page)).toBe(reopened + 1);
});
