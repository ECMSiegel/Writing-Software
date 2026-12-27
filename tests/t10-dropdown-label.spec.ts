import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// T314 (LP T10): a Dropdown inside a <label> must stay closed after a mouse pick.
async function openPdfEngine(page: Page) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  const trigger = page.locator('[data-setting="export.pdfEngine"]').getByRole("button", { name: "PDF engine", exact: true });
  await trigger.scrollIntoViewIfNeeded();
  await expect(trigger).toBeVisible();
  return trigger;
}

/** Mouse-pick the option at `index`; the list must stay closed afterwards. */
async function mousePick(page: Page, trigger: ReturnType<Page["getByRole"]>, index: number) {
  await trigger.click();
  const options = page.getByRole("option");
  await expect(options.first()).toBeVisible();
  await page.waitForTimeout(400); // reveal animation
  const option = options.nth(index);
  const text = ((await option.innerText()) ?? "").trim();
  await option.click();
  await page.waitForTimeout(700); // close animation, and any re-open
  await expect(page.getByRole("option")).toHaveCount(0);
  await expect(trigger).toContainText(text);
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
}

test("Settings PDF engine stays closed after a mouse pick", async ({ page }) => {
  await create(page, "T10 settings");
  const engine = await openPdfEngine(page);
  await mousePick(page, engine, 0);
});

test("keyboard choice still closes the list and returns focus to the trigger", async ({ page }) => {
  await create(page, "T10 keys");
  const engine = await openPdfEngine(page);
  await engine.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option").first()).toBeVisible();
  await page.waitForTimeout(400);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(700);
  await expect(page.getByRole("option")).toHaveCount(0);
  await expect(engine).toBeFocused();
});
