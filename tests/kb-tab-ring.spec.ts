import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// Keyboard focus (a script's focus() alone does not show the :focus-visible ring): start on the Projects tab, then Tab.
async function focusByKeyboard(page: Page, target: Locator) {
  await page.locator(".project-tabs > button").first().focus();
  for (let i = 0; i < 8; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

test("focused active and inactive project tabs keep the full ring inside the tab strip", async ({ page }) => {
  await create(page, "First tab");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Second tab");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();

  const tabs = page.locator(".project-tabs");
  await expect(tabs.locator(".project-tab")).toHaveCount(2);
  const checkFocusedTab = async (name: string) => {
    const button = tabs.locator(".project-tab").filter({ hasText: name }).locator("button").first();
    await focusByKeyboard(page, button);
    const result = await button.evaluate((el) => {
      const style = getComputedStyle(el);
      const buttonRect = el.getBoundingClientRect();
      const navRect = el.closest(".project-tabs")!.getBoundingClientRect();
      const ringWidth = Number.parseFloat(style.outlineWidth);
      const ringOffset = Number.parseFloat(style.outlineOffset);
      return {
        outlineStyle: style.outlineStyle,
        ringWidth,
        inside: buttonRect.left - (ringWidth + ringOffset) >= navRect.left
          && buttonRect.right + (ringWidth + ringOffset) <= navRect.right
          && buttonRect.top - (ringWidth + ringOffset) >= navRect.top
          && buttonRect.bottom + (ringWidth + ringOffset) <= navRect.bottom,
      };
    });
    expect(result.outlineStyle).toBe("solid");
    expect(result.ringWidth).toBe(2);
    expect(result.inside).toBe(true);
  };

  await checkFocusedTab("First tab");
  await checkFocusedTab("Second tab");
});
