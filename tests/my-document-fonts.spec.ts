import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { closeSettings } from "./helpers/settings";

// MY30b: "On screen" and "Exported document" are two named typefaces on the Page tab.
// A new project stores no export font here, so the export side starts at Sans. The preview offers no installed-font list, so this uses the three built-in faces; the status line for a
// chosen installed font and Word/PDF naming it need a native run (see notes/MY30b.md).

async function openPageTab(page: Page, title: string) {
  await create(page, title);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
}
// Settings is a popover: the editor stays mounted behind it, so its font is read in place.
async function editorFont(page: Page) {
  return page.locator(".ProseMirror").first().evaluate((el) => getComputedStyle(el).fontFamily);
}
// The two typeface rows now sit together under Writing > This document > Type.
const group = (page: Page, _name: string) => page.locator(".settings-section", { has: page.getByRole("heading", { name: "This document", exact: true }) });
async function pick(page: Page, button: string, option: string) {
  await page.getByRole("button", { name: button, exact: true }).click();
  await page.getByRole("option", { name: option }).click();
}

test("Writing > This document names the two looks, and the defaults leave the editor as it was", async ({ page }) => {
  await openPageTab(page, "Fonts defaults");
  await expect(group(page, "").getByRole("heading", { name: "Type", exact: true })).toBeVisible();
  await expect(group(page, "").getByText("On-screen typeface", { exact: true })).toBeVisible();
  await expect(group(page, "").getByText("Document typeface", { exact: true })).toBeVisible();
  await expect(group(page, "On screen").getByRole("button", { name: "On-screen typeface" })).toContainText("As before");
  await expect(group(page, "Exported document").getByRole("button", { name: "Document typeface" })).toContainText("Sans");
  await expect(group(page, "Exported document").getByRole("button", { name: "Copy from on screen" })).toBeVisible();
  // Nothing stored: the editor shows the interface font, as before this task.
  expect(await editorFont(page)).not.toContain("Times New Roman");
});

test("an on-screen font moves the editor and not the exported typeface", async ({ page }) => {
  await openPageTab(page, "Fonts screen");
  await pick(page, "On-screen typeface", "Serif (Times New Roman)");
  expect(await editorFont(page)).toContain("Times New Roman");
  await expect(group(page, "Exported document").getByRole("button", { name: "Document typeface" })).toContainText("Sans");
  await pick(page, "On-screen typeface", "Mono (Courier New)");
  expect(await editorFont(page)).toContain("Courier New");
});

test("an exported typeface does not move the editor", async ({ page }) => {
  await openPageTab(page, "Fonts export");
  const before = await editorFont(page);
  await pick(page, "Document typeface", "Courier New");
  expect(await editorFont(page)).toBe(before);
});

test("Copy from on screen makes the exported typeface the on-screen one", async ({ page }) => {
  await openPageTab(page, "Fonts copy");
  await pick(page, "On-screen typeface", "Mono (Courier New)");
  await expect(group(page, "Exported document").getByRole("button", { name: "Document typeface" })).toContainText("Sans");
  await group(page, "Exported document").getByRole("button", { name: "Copy from on screen" }).click();
  await expect(group(page, "Exported document").getByRole("button", { name: "Document typeface" })).toContainText("Courier New");
});

test("the exported typeface list says what sans means in an export", async ({ page }) => {
  await openPageTab(page, "Fonts labels");
  await page.getByRole("button", { name: "Document typeface", exact: true }).click();
  await expect(page.getByRole("option", { name: "Sans (Arial in Word, Noto Sans in PDF)" })).toBeVisible();
});

test("a screenplay keeps its Tab and styles dropdown when only the export typeface changes", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Screenplay", exact: true }).click();
  await page.getByLabel("Project title").fill("Fonts screenplay");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const styles = page.getByRole("button", { name: "Screenplay paragraph style" });
  await expect(styles).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  await pick(page, "Document typeface", "Times New Roman");
  await closeSettings(page);
  // Back to the writing view through the first section in the sidebar.
  await page.getByRole("button", { name: "Scene 1", exact: true }).first().click();
  await expect(styles).toBeVisible();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const paragraph = editor.locator("p").first();
  await editor.press("End");
  await editor.press("Tab");
  // FX-19: the starter line is already a Scene, so Tab takes it to the next style, Action.
  await expect(paragraph).toHaveAttribute("data-paragraph-style", "action");
});
