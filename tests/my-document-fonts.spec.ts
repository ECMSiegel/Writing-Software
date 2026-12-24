import { test, expect, type Page } from "@playwright/test";
import { create, select } from "./pages-helpers";
import { closeSettings } from "./helpers/settings";

// The page shows the Document typeface, the face that prints (G3). The old "On-screen typeface" row moves
// nothing on the page now and goes with the Page setup popover. A new project here is seeded with Sans, which is Arial. The preview offers
// no installed-font list, so this uses the three built-in faces; a chosen installed font named by Word/PDF needs a
// native run.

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

test("Writing > This document names the two looks, and Sans is Arial on the page", async ({ page }) => {
  await openPageTab(page, "Fonts defaults");
  await expect(group(page, "").getByRole("heading", { name: "Type", exact: true })).toBeVisible();
  await expect(group(page, "").getByText("On-screen typeface", { exact: true })).toBeVisible();
  await expect(group(page, "").getByText("Document typeface", { exact: true })).toBeVisible();
  await expect(group(page, "On screen").getByRole("button", { name: "On-screen typeface" })).toContainText("As before");
  await expect(group(page, "Exported document").getByRole("button", { name: "Document typeface" })).toContainText("Sans (Arial)");
  await expect(group(page, "Exported document").getByRole("button", { name: "Copy from on screen" })).toBeVisible();
  expect(await editorFont(page)).toMatch(/^"?Arial/);
});

test("the page follows the Document typeface", async ({ page }) => {
  await openPageTab(page, "Fonts export");
  await pick(page, "Document typeface", "Courier New");
  expect(await editorFont(page)).toMatch(/^"?Courier New/);
  await pick(page, "Document typeface", "Times New Roman");
  expect(await editorFont(page)).toMatch(/^"?Times New Roman/);
});

test("Copy from on screen keeps the typeface that prints", async ({ page }) => {
  await openPageTab(page, "Fonts copy");
  await group(page, "Exported document").getByRole("button", { name: "Copy from on screen" }).click();
  await expect(group(page, "Exported document").getByRole("button", { name: "Document typeface" })).toContainText("Sans (Arial)");
  expect(await editorFont(page)).toMatch(/^"?Arial/);
});

test("the typeface list names the face each keyword is", async ({ page }) => {
  await openPageTab(page, "Fonts labels");
  await page.getByRole("button", { name: "Document typeface", exact: true }).click();
  await expect(page.getByRole("option", { name: "Sans (Arial)" })).toBeVisible();
});

test("a screenplay keeps its Tab and styles dropdown whatever its Document typeface", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Screenplay", exact: true }).click();
  await page.getByLabel("Project title").fill("Fonts screenplay");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const styles = page.getByRole("button", { name: "Screenplay paragraph style" });
  await expect(styles).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  // Twice: the second change must not forget what the first one kept.
  await pick(page, "Document typeface", "Sans (Arial)");
  await pick(page, "Document typeface", "Times New Roman");
  await closeSettings(page);
  // Back to the writing view through the first section in the sidebar.
  await page.getByRole("button", { name: "Scene 1", exact: true }).first().click();
  expect(await editorFont(page)).toMatch(/^"?Times New Roman/);
  await expect(styles).toBeVisible();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const paragraph = editor.locator("p").first();
  await editor.press("End");
  await editor.press("Tab");
  // FX-19: the starter line is already a Scene, so Tab takes it to the next style, Action.
  await expect(paragraph).toHaveAttribute("data-paragraph-style", "action");
});

test("another project set in Courier New gets no screenplay tools: Tab still indents", async ({ page }) => {
  await openPageTab(page, "Fonts essay");
  await pick(page, "Document typeface", "Courier New");
  await closeSettings(page);
  expect(await editorFont(page)).toMatch(/^"?Courier New/);
  await expect(page.getByRole("button", { name: "Screenplay paragraph style" })).toHaveCount(0);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("First words.");
  await select(editor, 1);
  await editor.press("Tab");
  const paragraph = editor.locator("p").first();
  await expect(paragraph).toHaveCSS("text-indent", "48px");
  await expect(paragraph).not.toHaveAttribute("data-paragraph-style");
});
