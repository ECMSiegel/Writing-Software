import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

const groupLabelStyle = async (page: Page) => {
  const heading = page.locator(".dropdown-heading").filter({ hasText: "Sort by" }).first();
  return heading.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      textTransform: style.textTransform,
      letterSpacing: style.letterSpacing,
      fontWeight: style.fontWeight,
      color: style.color,
      fontSize: style.fontSize,
    };
  });
};

test("eyebrow labels share the Sort by group label look", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await create(page, "Group label project");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Distinctive phrase for text search.");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Sort projects" }).click();
  const expected = await groupLabelStyle(page);
  expect(expected).toEqual({
    textTransform: "uppercase",
    letterSpacing: expect.any(String),
    fontWeight: "400",
    color: expect.any(String),
    fontSize: expect.any(String),
  });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Search projects" }).click();
  const search = page.getByRole("searchbox", { name: "Filter projects by title" });
  await search.fill("Distinctive phrase");
  const inText = page.locator(".library-text-search .eyebrow");
  await expect(inText).toBeVisible();
  await expect(inText).toHaveCSS("text-transform", "uppercase");
  await expect(inText).toHaveCSS("letter-spacing", expected.letterSpacing);
  await expect(inText).toHaveCSS("font-weight", expected.fontWeight);
  await expect(inText).toHaveCSS("color", expected.color);
  await expect(inText).toHaveCSS("font-size", expected.fontSize);
});
