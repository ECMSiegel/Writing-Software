import { expect, type Page } from "@playwright/test";
import { create } from "../pages-helpers";
import { addSection as newSection } from "./sidebar";

// What the specs of sidebar changes and their Undo share: the Manuscript's rows by their words, and a Blank project
// with three sections.
export const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor" }).first();
export const row = (page: Page, title: string) =>
  page.locator('.sidebar-groups [data-group="manuscript"] .entry-row').filter({ hasText: title });
export const titles = (page: Page) => page.locator('.sidebar-groups [data-group="manuscript"] .entry-row .entry-main > span');

export async function addSection(page: Page, title: string, text: string) {
  await newSection(page, title);
  await editorOf(page).fill(text);
}

/** A new project with Opening, Bee and Cee, its editor returned. */
export async function setup(page: Page, project: string) {
  await create(page, project);
  const editor = editorOf(page);
  await editor.fill("Opening words.");
  await addSection(page, "Bee", "Bee words.");
  await addSection(page, "Cee", "Cee words.");
  await expect(titles(page)).toHaveText(["Opening", "Bee", "Cee"]);
  return editor;
}

export async function deleteFromSidebar(page: Page, title: string) {
  await row(page, title).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  await expect(titles(page)).not.toContainText([title]);
}

export const undoKey = async (page: Page) => {
  await editorOf(page).click();
  await page.keyboard.press("ControlOrMeta+z");
};
export const redoKey = async (page: Page) => {
  await editorOf(page).click();
  await page.keyboard.press("ControlOrMeta+Shift+z");
};
