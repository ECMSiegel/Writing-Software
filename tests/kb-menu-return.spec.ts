import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { clearFocusCalls, focusCalls, recordFocusCalls } from "./helpers/focusCalls";

async function addResearchSource(page: Page, sourceTitle: string) {
  await page.getByRole("button", { name: "Research", exact: true }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill(sourceTitle);
  await page.getByRole("button", { name: "Close research", exact: true }).click();
  const sourceBtn = page.locator("aside.sidebar button.entry-main").filter({ hasText: sourceTitle });
  if (!(await sourceBtn.isVisible())) {
    await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  }
  await expect(sourceBtn).toBeVisible();
}

test("Research source row, Projects row menu, and Projects Peek restore focus with focusVisible: true", async ({ page }) => {
  await recordFocusCalls(page);
  await page.setViewportSize({ width: 1240, height: 840 });

  await create(page, "KB-6 Project");
  await addResearchSource(page, "Analytical Engine");
  const sourceBtn = page.locator("aside.sidebar button.entry-main").filter({ hasText: "Analytical Engine" });
  await expect(sourceBtn).toBeVisible();

  await sourceBtn.click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();
  await clearFocusCalls(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);

  await expect(sourceBtn).toBeFocused();
  const sidebarFocusVisible = await sourceBtn.evaluate((el) => el.matches(":focus-visible"));
  expect(sidebarFocusVisible, "sidebar Research source row :focus-visible").toBe(true);
  const sidebarCalls = await focusCalls(page);
  expect.soft(
    sidebarCalls.some((c) => c.target.includes("entry-main") && c.focusVisible === true),
    `sidebar restoring focus call must pass focusVisible: true (got ${JSON.stringify(sidebarCalls)})`,
  ).toBe(true);

  await page.getByRole("button", { name: "Projects", exact: true }).click();
  const projectBtn = page.getByRole("main", { name: "Projects" }).getByRole("button", { name: "KB-6 Project", exact: true });
  await expect(projectBtn).toBeVisible();

  await projectBtn.click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();
  await clearFocusCalls(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);

  await expect(projectBtn).toBeFocused();
  const projectMenuFocusVisible = await projectBtn.evaluate((el) => el.matches(":focus-visible"));
  expect(projectMenuFocusVisible, "Projects row after menu Escape :focus-visible").toBe(true);
  const projectMenuCalls = await focusCalls(page);
  expect.soft(
    projectMenuCalls.some((c) => c.target.includes("KB-6 Project") && c.focusVisible === true),
    `Projects menu restoring focus call must pass focusVisible: true (got ${JSON.stringify(projectMenuCalls)})`,
  ).toBe(true);

  await page.keyboard.press("Space");
  const peekDialog = page.getByRole("dialog", { name: "Peek at KB-6 Project" });
  await expect(peekDialog).toBeVisible();
  await clearFocusCalls(page);
  await page.keyboard.press("Escape");
  await expect(peekDialog).toHaveCount(0);

  await expect(projectBtn).toBeFocused();
  const peekFocusVisible = await projectBtn.evaluate((el) => el.matches(":focus-visible"));
  expect(peekFocusVisible, "Projects row after Peek Escape :focus-visible").toBe(true);
  await expect
    .configure({ soft: true })
    .poll(async () => (await focusCalls(page)).some((c) => c.target.includes("KB-6 Project") && c.focusVisible === true), {
      message: "Peek restoring focus call must pass focusVisible: true",
    })
    .toBe(true);
});
