import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { findBox, projectWithPdf, region, toolbar } from "./helpers/pdf";

const PHRASE = "the red lantern";
const PAGES = Array.from({ length: 12 }, (_, i) =>
  i === 1 || i === 4 || i === 8 ? [`Page ${i + 1}`, `Here is ${PHRASE} on this page.`] : [`Page ${i + 1}`, "Plain filler text only."],
);

async function openPdf(page: Page, title: string) {
  const open = await projectWithPdf(page, title, "find.pdf", await textPdf(PAGES));
  await open.click();
  await expect(region(page, "find.pdf")).toBeVisible();
  await expect(findBox(page)).toBeVisible();
}

async function expectRegionFocusedVisible(page: Page) {
  const reg = region(page, "find.pdf");
  const isActive = await reg.evaluate((el) => document.activeElement === el);
  expect(isActive).toBe(true);
  const focusVisible = await reg.evaluate((el) => el.matches(":focus-visible"));
  expect(focusVisible).toBe(true);
  const outlineStyle = await reg.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outlineStyle).not.toBe("none");
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
});

test("Escape in find box with a match clears marks and returns focus to scroll region", async ({ page }) => {
  await openPdf(page, "Escape with match");
  await findBox(page).click();
  await page.keyboard.type(PHRASE);
  await page.keyboard.press("Enter");
  await expect(toolbar(page).getByText("1 of 3", { exact: true })).toBeVisible();
  await expect(page.locator("[data-hit-current]")).toHaveCount(1);

  await page.keyboard.press("Escape");
  await expect(page.locator("[data-hit-current], [data-hit]")).toHaveCount(0);
  await expect(findBox(page)).toHaveValue("");
  await expectRegionFocusedVisible(page);

  await page.keyboard.press("Shift+Tab");
  await expect(findBox(page)).toBeFocused();

  await page.keyboard.press("Escape");
  await expectRegionFocusedVisible(page);
});
