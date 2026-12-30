import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { insertFootnote } from "./helpers/research";

// ED-16: "Open note at caret" opens the note of the footnote number next to the caret.

async function setUp(page: Page) {
  await page.setViewportSize({ width: 1800, height: 1000 });
  await create(page, "Open note project");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Evidence here.");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await insertFootnote(page);
  await page.getByLabel("Footnote 1 text").fill("Open note words");
  await page.getByRole("button", { name: "Close research" }).click();
  await expect(page.locator(".research-aside")).toHaveCount(0);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  return editor;
}
const palette = (page: Page) => page.getByRole("dialog", { name: "Command palette" });

// NOTE03: a note of the writer's own words has no source; it lives on the Notes tab.
test("a click on the number of a note with no source opens it on the Notes tab", async ({ page }) => {
  const editor = await setUp(page);
  await editor.locator("[data-footnote-id]").click();
  await expect(page.locator('.research-tabs button[data-tab="notes"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".research-panel").getByLabel("Footnote text", { exact: true })).toBeFocused();
});

test("the palette's Open note at caret opens the note of the number next to the caret", async ({ page }) => {
  const editor = await setUp(page);
  await editor.click();
  await page.keyboard.press("Meta+ArrowDown");
  await expect(page.locator(".research-panel")).toHaveCount(0);
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toBeVisible();
  await page.keyboard.type("Open note at caret");
  await expect(palette(page).getByRole("option").first()).toContainText("Open note at caret");
  await page.keyboard.press("Enter");
  // The same result as a click on the number: Research opens on that note.
  await expect(page.locator(".research-panel")).toBeVisible();
});
