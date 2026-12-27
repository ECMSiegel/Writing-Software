import { test, expect } from "@playwright/test";
import { create, setPageView } from "./pages-helpers";

test("a book title is italic in the editor's note list and in the footnote area", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); // WS-17: wide enough that the Research panel does not tuck the sidebar
  await create(page, "Italic notes");
  await setPageView(page, false);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Evidence here.");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Interior Chinatown");
  await page.getByLabel("Authors", { exact: true }).fill("Charles Yu");
  await page.getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
  // Leave the note's text editor so the row shows the citation.
  await editor.click();
  const note = page.locator(".footnote-row .footnote-body em", { hasText: "Interior Chinatown" });
  await expect(note.first()).toBeVisible();
  const area = page.locator(".footnote-area em", { hasText: "Interior Chinatown" });
  await expect(area.first()).toBeVisible();
});
