import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// MY30b: "On screen" and "Exported document" are two named typefaces on the Page tab.
// A new project stores no export font here, so the export side starts at Sans. The preview offers no installed-font list, so this uses the three built-in faces; the status line for a
// chosen installed font and Word/PDF naming it need a native run (see notes/MY30b.md).

async function openPageTab(page: Page, title: string) {
  await create(page, title);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Page", exact: true }).click();
}
// The editor is not on screen while Settings is, so open the first section, read its font, and come back.
async function editorFont(page: Page) {
  await page.getByRole("button", { name: /Opening/ }).first().click();
  const font = await page.locator(".ProseMirror").first().evaluate((el) => getComputedStyle(el).fontFamily);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Page", exact: true }).click();
  return font;
}
const group = (page: Page, name: string) => page.locator(".settings-section", { has: page.getByRole("heading", { name, exact: true }) });
async function pick(page: Page, button: string, option: string) {
  await page.getByRole("button", { name: button, exact: true }).click();
  await page.getByRole("option", { name: option }).click();
}

test("the Page tab names the two looks, and the defaults leave the editor as it was", async ({ page }) => {
  await openPageTab(page, "Fonts defaults");
  await expect(group(page, "On screen")).toBeVisible();
  await expect(group(page, "Exported document")).toBeVisible();
  await expect(group(page, "On screen").getByRole("button", { name: "On-screen typeface" })).toContainText("As before");
  await expect(group(page, "Exported document").getByRole("button", { name: "Exported typeface" })).toContainText("Sans");
  await expect(group(page, "Exported document").getByRole("button", { name: "Copy from on screen" })).toBeVisible();
  // Nothing stored: the editor shows the interface font, as before this task.
  expect(await editorFont(page)).not.toContain("Times New Roman");
});

test("an on-screen font moves the editor and not the exported typeface", async ({ page }) => {
  await openPageTab(page, "Fonts screen");
  await pick(page, "On-screen typeface", "Serif (Times New Roman)");
  expect(await editorFont(page)).toContain("Times New Roman");
  await expect(group(page, "Exported document").getByRole("button", { name: "Exported typeface" })).toContainText("Sans");
  await pick(page, "On-screen typeface", "Mono (Courier New)");
  expect(await editorFont(page)).toContain("Courier New");
  // The Export panel on the same tab still shows the export font.
  await expect(page.getByRole("button", { name: "Export typeface", exact: true })).toContainText("Sans");
});

test("an exported typeface moves the Export panel and not the editor", async ({ page }) => {
  await openPageTab(page, "Fonts export");
  const before = await editorFont(page);
  await pick(page, "Exported typeface", "Courier New");
  await expect(page.getByRole("button", { name: "Export typeface", exact: true })).toContainText("Courier New");
  expect(await editorFont(page)).toBe(before);
  // The Export panel's own dropdown leaves the editor alone too.
  await pick(page, "Export typeface", "Courier New");
  expect(await editorFont(page)).toBe(before);
});

test("Copy from on screen makes the exported typeface the on-screen one", async ({ page }) => {
  await openPageTab(page, "Fonts copy");
  await pick(page, "On-screen typeface", "Mono (Courier New)");
  await expect(group(page, "Exported document").getByRole("button", { name: "Exported typeface" })).toContainText("Sans");
  await group(page, "Exported document").getByRole("button", { name: "Copy from on screen" }).click();
  await expect(group(page, "Exported document").getByRole("button", { name: "Exported typeface" })).toContainText("Courier New");
  await expect(page.getByRole("button", { name: "Export typeface", exact: true })).toContainText("Courier New");
});

test("the exported typeface list says what sans means in an export", async ({ page }) => {
  await openPageTab(page, "Fonts labels");
  await page.getByRole("button", { name: "Exported typeface", exact: true }).click();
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
  await page.getByRole("tab", { name: "Page", exact: true }).click();
  await pick(page, "Exported typeface", "Times New Roman");
  // Back to the writing view through the first section in the sidebar.
  await page.getByRole("button", { name: "Scene 1", exact: true }).first().click();
  await expect(styles).toBeVisible();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const paragraph = editor.locator("p").first();
  await editor.press("End");
  await editor.press("Tab");
  await expect(paragraph).toHaveAttribute("data-paragraph-style", "scene");
});
