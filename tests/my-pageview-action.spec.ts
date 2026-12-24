import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 1280, height: 800 } });

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

async function pageViewPressed(page: Page) {
  // At 1280 px the toggle lives in More formatting (since the bar lost buttons in 0.8.0, everything fits at 1440);
  // read it there, then close the popover.
  await page.getByRole("button", { name: "More formatting", exact: true }).click();
  const more = page.getByRole("dialog", { name: "More formatting" });
  const value = await more.getByRole("button", { name: "Page view", exact: true }).getAttribute("aria-pressed");
  await page.keyboard.press("Escape");
  await expect(more).toHaveCount(0);
  return value;
}

test("Page view is available and runs from the command palette", async ({
  page,
}) => {
  await createProject(page, "Page view action");
  expect(await pageViewPressed(page)).toBe("true");

  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("Meta+Shift+p");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(palette).toBeVisible();
  await page.getByRole("combobox", { name: "Search commands" }).fill("page view");
  const option = palette.getByRole("option");
  await expect(option).toHaveCount(1);
  await expect(option).toContainText("Page view");
  await page.keyboard.press("Enter");

  await expect.poll(() => pageViewPressed(page)).toBe("false");
});

test("Page view still toggles from More formatting at 1280 px", async ({
  page,
}) => {
  await createProject(page, "Page view in More");
  await page.getByRole("button", { name: "More formatting", exact: true }).click();
  const more = page.getByRole("dialog", { name: "More formatting" });
  const toggle = more.getByRole("button", { name: "Page view", exact: true });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.click();
  await expect.poll(() => pageViewPressed(page)).toBe("false");
});

test("Page view shows in Settings > Shortcuts with no key", async ({ page }) => {
  await createProject(page, "Page view shortcuts");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  await page.getByRole("region", { name: "Shortcuts" }).getByRole("button", { name: "View", exact: true }).click();
  const row = page.getByRole("region", { name: "Shortcuts" }).locator('[data-shortcut="view.pageView"]');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Page view");
  await expect(row.locator(".shortcut-chord")).not.toHaveText(/[⌘⌥⌃⇧]/);
});
