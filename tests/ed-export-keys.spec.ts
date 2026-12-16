import { test, expect, type Page } from "@playwright/test";

// ED-12: every control in the Export popover is a Tab stop and Tab wraps inside the popover.

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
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
  "Font size",
  "Line spacing",
  "First-line indent",
  "Include bibliography",
  // RD-1 (0.7.0): the Section headings row sits between Include bibliography and PDF engine.
  "Section headings",
  "PDF engine",
  "Word (.docx)",
  "PDF",
  "Markdown",
  "Markdown with images (.zip)",
  "Plain text",
  "Preview PDF",
  "Complete project (.json)",
];

async function openAndFocusFirstControl(page: Page) {
  await createProject(page, "Export keys");
  await exportButton(page).click();
  await expect(popover(page)).toBeVisible();
  // Opening focuses the first export row; wait for that, then move to Font size by click-free focus.
  await expect.poll(() => focusedName(page)).toBe("Word (.docx)");
  await popover(page).getByLabel("Font size").focus();
  await expect.poll(() => focusedName(page)).toBe("Font size");
}

test("Tab visits every control and every row, then wraps to Font size", async ({ page }) => {
  await openAndFocusFirstControl(page);
  const seen: string[] = ["Font size"];
  for (let i = 0; i < ORDER.length - 1; i++) {
    await page.keyboard.press("Tab");
    await expect(popover(page)).toBeVisible();
    seen.push(await focusedName(page));
  }
  expect(seen.map((s) => s.replace(/\s+/g, " "))).toEqual(ORDER.map((s) => s));
  await page.keyboard.press("Tab");
  await expect(popover(page)).toBeVisible();
  expect(await focusedName(page)).toBe("Font size");
});

test("Shift+Tab from Font size lands on the last export row", async ({ page }) => {
  await openAndFocusFirstControl(page);
  await page.keyboard.press("Shift+Tab");
  await expect(popover(page)).toBeVisible();
  expect(await focusedName(page)).toBe("Complete project (.json)");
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

// An open Line spacing list holds the focus itself; it still counts as the Line spacing stop.
const lineSpacingList = (page: Page) => page.getByRole("listbox", { name: "Line spacing" });
async function openLineSpacingFromKeyboard(page: Page) {
  await openAndFocusFirstControl(page);
  await page.keyboard.press("Tab");
  await expect.poll(() => focusedName(page)).toBe("Line spacing");
  await page.keyboard.press("ArrowDown");
  await expect(lineSpacingList(page)).toBeFocused();
}

test("Tab from an open Line spacing list closes it and goes on to First-line indent", async ({ page }) => {
  await openLineSpacingFromKeyboard(page);
  await page.keyboard.press("Tab");
  await expect(lineSpacingList(page)).toHaveCount(0);
  await expect(popover(page)).toBeVisible();
  await expect.poll(() => focusedName(page)).toBe("First-line indent");
});

test("Shift+Tab from an open Line spacing list closes it and goes back to Font size", async ({ page }) => {
  await openLineSpacingFromKeyboard(page);
  await page.keyboard.press("Shift+Tab");
  await expect(lineSpacingList(page)).toHaveCount(0);
  await expect(popover(page)).toBeVisible();
  await expect.poll(() => focusedName(page)).toBe("Font size");
});
