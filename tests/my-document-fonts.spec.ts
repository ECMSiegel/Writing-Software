import { test, expect, type Page } from "@playwright/test";
import { create, select } from "./pages-helpers";
import { chooseSetup, closeDocumentSetup, openDocumentSetup, setupRow } from "./helpers/documentSetup";

// The page shows the chosen typeface, the face that prints (G3). Its one row is Document setup > Text > Typeface. A new
// project here is seeded with Sans, which is Arial. The preview offers no installed-font list, so this uses the three
// built-in faces; a chosen installed font named by Word/PDF needs a native run.

async function openText(page: Page, title: string) {
  await create(page, title);
  await openDocumentSetup(page, "text");
}
async function editorFont(page: Page) {
  return page.locator(".ProseMirror").first().evaluate((el) => getComputedStyle(el).fontFamily);
}
const face = (page: Page) => setupRow(page, "font").getByRole("button");
const pick = (page: Page, option: string) => chooseSetup(page, "font", option);

test("the Typeface row names the face, and Sans is Arial on the page", async ({ page }) => {
  await openText(page, "Fonts defaults");
  await expect(face(page)).toContainText("Sans (Arial)");
  expect(await editorFont(page)).toMatch(/^"?Arial/);
});

test("the page follows the Typeface row", async ({ page }) => {
  await openText(page, "Fonts export");
  await pick(page, "Mono (Courier New)");
  await expect.poll(() => editorFont(page)).toMatch(/^"?Courier New/);
  await pick(page, "Serif (Times New Roman)");
  await expect.poll(() => editorFont(page)).toMatch(/^"?Times New Roman/);
});

test("the typeface list names the face each keyword is", async ({ page }) => {
  await openText(page, "Fonts labels");
  await face(page).click();
  await expect(page.getByRole("option", { name: "Sans (Arial)" })).toBeVisible();
});

test("a screenplay keeps its Tab and styles dropdown whatever its typeface", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Screenplay", exact: true }).click();
  await page.getByLabel("Project title").fill("Fonts screenplay");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const styles = page.getByRole("button", { name: "Screenplay paragraph style" });
  await expect(styles).toBeVisible();
  await openDocumentSetup(page, "text");
  // Twice: the second change must not forget what the first one kept.
  await pick(page, "Sans (Arial)");
  await pick(page, "Serif (Times New Roman)");
  await closeDocumentSetup(page);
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
  await openText(page, "Fonts essay");
  await pick(page, "Mono (Courier New)");
  await closeDocumentSetup(page);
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
