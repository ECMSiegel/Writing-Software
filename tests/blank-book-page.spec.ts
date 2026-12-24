import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// G2: a new Blank project is a book page (serif 12 pt, 1.15, half-inch first-line indent) with Scroll through
// sections on, and so is an import whose file brings no look of its own.
// A clean profile: without this the config's seed saves the old Blank as the new-project default.
test.use({ storageState: { cookies: [], origins: [] } });

/** Ratios to the font size, so zoom makes no difference: half an inch over 12 pt is 3. */
const look = (page: Page, index: number) =>
  page.locator(".ProseMirror p").nth(index).evaluate((p) => {
    const s = getComputedStyle(p);
    const size = parseFloat(s.fontSize);
    return { indent: parseFloat(s.textIndent) / size, line: parseFloat(s.lineHeight) / size, font: s.fontFamily };
  });

async function expectBookPage(page: Page, index: number) {
  const got = await look(page, index);
  expect(got.indent).toBeCloseTo(3, 2);
  expect(Math.abs(got.line - 1.15)).toBeLessThan(0.01);
  expect(got.font).toMatch(/^"?Times New Roman/);
}

test("a new Blank project is a book page with Scroll through sections on", async ({ page }) => {
  await create(page, "Book page");
  await expectBookPage(page, 0);
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.type("The first paragraph.");
  await page.keyboard.press("Enter");
  await page.keyboard.type("The second paragraph.");
  await expect(page.locator(".ProseMirror p")).toHaveCount(2);
  await expectBookPage(page, 0);
  await expectBookPage(page, 1);
});

test("an import that brings no look of its own starts the same way", async ({ page }) => {
  await page.goto("/");
  await page.locator("#import-writing-text").setInputFiles({
    name: "Letter.html",
    mimeType: "text/html",
    buffer: Buffer.from("<p>An imported paragraph.</p><p>And a second one.</p>"),
  });
  const preview = page.getByRole("dialog", { name: "Import writing" });
  await preview.getByLabel("Project title").fill("Imported book");
  await preview.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.locator(".ProseMirror p").first()).toHaveText("An imported paragraph.");
  await expectBookPage(page, 0);
  await expectBookPage(page, 1);
  await expect(page.locator(".section-scroll")).toHaveCount(1);
});
