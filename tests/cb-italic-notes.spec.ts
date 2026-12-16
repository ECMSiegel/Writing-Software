import { test, expect } from "@playwright/test";
import { setPageView } from "./pages-helpers";

test("a book title is italic in the editor's note list and in the Read view", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 }); // WS-17: wide enough that the Research panel does not tuck the sidebar
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Italic notes");
  await page.getByRole("button", { name: "Save", exact: true }).click();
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
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: testInfo.outputPath(`note-list-${scheme}.png`) });
  }
  await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
  const read = page.locator(".manuscript-read em", { hasText: "Interior Chinatown" });
  await expect(read.first()).toBeVisible();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: testInfo.outputPath(`read-notes-${scheme}.png`) });
  }
});
