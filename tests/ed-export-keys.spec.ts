import { test, expect, type Page } from "@playwright/test";
import { seedHeadingAndSource } from "./look-surfaces/I1";

// ED-12: every control in the Export popover is a Tab stop and Tab wraps inside the popover. A greyed tick is one stop
// too (its row), never a dead one.

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}
const exportButton = (page: Page) =>
  page.locator(".topbar").getByRole("button", { name: "Export", exact: true });
const popover = (page: Page) => page.getByRole("menu", { name: "Export" });
const focusedName = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return (
      el?.getAttribute("aria-label") ||
      el?.textContent?.trim() ||
      el?.closest("label")?.textContent?.trim() ||
      ""
    );
  });

const ORDER = [
  "Contents",
  "Bibliography",
  "Preview PDF",
  "PDF",
  "Word (.docx)",
  "Markdown",
  "Markdown with images (.zip)",
  "Plain text",
  "Complete project (.pwproject)",
];
/** The first tick: its box, or (greyed) its row. */
const contents = (page: Page, greyed: boolean) =>
  popover(page).getByRole(greyed ? "group" : "checkbox", { name: "Contents", exact: true });

async function openAndFocusFirstControl(page: Page, greyed = false) {
  await createProject(page, "Export keys");
  if (!greyed) await seedHeadingAndSource(page);
  await exportButton(page).click();
  await expect(popover(page)).toBeVisible();
  // Opening focuses the first action row; wait for that, then move to Contents by click-free focus.
  await expect.poll(() => focusedName(page)).toBe("Preview PDF");
  await contents(page, greyed).focus();
  await expect.poll(() => focusedName(page)).toBe("Contents");
}

for (const greyed of [false, true]) {
  test(`Tab visits every tick and every row, then wraps to Contents (${greyed ? "both ticks greyed" : "both ticks usable"})`, async ({ page }) => {
    await openAndFocusFirstControl(page, greyed);
    const seen: string[] = ["Contents"];
    for (let i = 0; i < ORDER.length - 1; i++) {
      await page.keyboard.press("Tab");
      await expect(popover(page)).toBeVisible();
      seen.push(await focusedName(page));
    }
    expect(seen).toEqual(ORDER);
    await page.keyboard.press("Tab");
    await expect(popover(page)).toBeVisible();
    await expect(contents(page, greyed)).toBeFocused();
  });
}

test("Shift+Tab from Contents lands on the last export row", async ({ page }) => {
  await openAndFocusFirstControl(page);
  await page.keyboard.press("Shift+Tab");
  await expect(popover(page)).toBeVisible();
  expect(await focusedName(page)).toBe("Complete project (.pwproject)");
});

test("Escape closes the popover and returns focus to the Export button", async ({ page }) => {
  await openAndFocusFirstControl(page);
  await page.keyboard.press("Escape");
  await expect(popover(page)).toHaveCount(0);
  await expect(exportButton(page)).toBeFocused();
});

test("a click outside closes the popover", async ({ page }) => {
  await openAndFocusFirstControl(page);
  await page.mouse.click(5, 400);
  await expect(popover(page)).toHaveCount(0);
});
