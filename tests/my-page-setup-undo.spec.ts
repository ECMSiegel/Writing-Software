import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// MY60f-c: the Page setup rows (Page numbers, Page header text, Different first page, Position)
// are undo steps through the project undo path.

test.use({ viewport: { width: 1280, height: 900 } });

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });

async function openSetup(page: Page) {
  const bar = page.getByRole("toolbar", { name: "Formatting" });
  const direct = bar.getByRole("button", { name: "Page setup", exact: true });
  if (await direct.isVisible().catch(() => false)) await direct.click();
  else {
    await bar.getByRole("button", { name: "More formatting", exact: true }).click();
    await page.getByRole("button", { name: "Page setup", exact: true }).last().click();
  }
  const dialog = page.getByRole("dialog", { name: "Page setup" });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function settings(page: Page, title: string) {
  await page.waitForTimeout(1500);
  return page.evaluate((t) => {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith("folio.preview.project.")) continue;
      const p = JSON.parse(localStorage.getItem(key)!);
      if (p.title === t) return p.documentSettings ?? {};
    }
    return null;
  }, title);
}

// The project undo path has no redo (only the editor's own text has one), so none is tested here.
async function undo(page: Page) {
  await editorOf(page).click();
  await page.keyboard.press("ControlOrMeta+z");
}

test("Page numbers toggle, position and a typed header text each undo as one step", async ({ page }) => {
  await create(page, "Setup undo");
  let dialog = await openSetup(page);
  await dialog.getByRole("checkbox", { name: "Page numbers" }).uncheck();
  await page.keyboard.press("Escape");
  await undo(page);
  dialog = await openSetup(page);
  await expect(dialog.getByRole("checkbox", { name: "Page numbers" })).toBeChecked();
  expect((await settings(page, "Setup undo")).pageNumbers).not.toBe(false);
  await page.keyboard.press("Escape");
  dialog = await openSetup(page);
  await dialog.getByRole("checkbox", { name: "Page numbers" }).check();
  await page.keyboard.press("Escape");

  // Position
  dialog = await openSetup(page);
  await dialog.getByRole("button", { name: "Page number position" }).click();
  await page.getByRole("option", { name: "Top centre" }).click();
  await page.keyboard.press("Escape");
  await undo(page);
  dialog = await openSetup(page);
  await expect(dialog.getByRole("button", { name: "Page number position" })).not.toContainText("Top centre");
  await page.keyboard.press("Escape");

  // Typed header text: one step for the whole word.
  dialog = await openSetup(page);
  const field = dialog.getByRole("textbox", { name: "Page header text" });
  await field.click();
  await page.keyboard.type("Siegel");
  await expect(field).toHaveValue("Siegel");
  await page.keyboard.press("Escape");
  await undo(page);
  dialog = await openSetup(page);
  await expect(dialog.getByRole("textbox", { name: "Page header text" })).toHaveValue("");
  expect((await settings(page, "Setup undo")).pageHeaderText ?? "").toBe("");
  await page.keyboard.press("Escape");

  // The undone value was saved and survives a reload.
  await page.reload();
  await page.getByRole("button", { name: /Setup undo/ }).first().click();
  dialog = await openSetup(page);
  await expect(dialog.getByRole("textbox", { name: "Page header text" })).toHaveValue("");
});

test("undo after switching projects never writes into the other project", async ({ page }) => {
  await create(page, "Setup A");
  const dialog = await openSetup(page);
  await dialog.getByRole("checkbox", { name: "Page numbers" }).uncheck();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Setup B");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(editorOf(page)).toBeVisible();
  await undo(page);
  expect((await settings(page, "Setup B")).pageNumbers).not.toBe(false);
  expect((await settings(page, "Setup A")).pageNumbers).toBe(false);
});

// MY60f-c2: Cmd+Z with focus still on a Page setup control undoes the change; a text field keeps its own undo.
test("Cmd+Z with focus on the Page numbers or Different first page checkbox or the Position control undoes it", async ({ page }) => {
  await create(page, "Setup focus");
  const dialog = await openSetup(page);
  const numbers = dialog.getByRole("checkbox", { name: "Page numbers" });
  // Space on the focused box, not a click: WebKit does not give a clicked checkbox the focus.
  await numbers.press("Space");
  await expect(numbers).not.toBeChecked();
  await expect(numbers).toBeFocused();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(numbers).toBeChecked();

  const first = dialog.getByRole("checkbox", { name: "Different first page" });
  const before = await first.isChecked();
  await first.press("Space");
  await expect(first).toBeChecked({ checked: !before });
  await expect(first).toBeFocused();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(first).toBeChecked({ checked: before });

  const position = dialog.getByRole("button", { name: "Page number position" });
  await position.click();
  await page.getByRole("option", { name: "Top centre" }).click();
  await expect(position).toContainText("Top centre");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(position).not.toContainText("Top centre");
});

test("Cmd+Z inside the Page header text field stays the field's own undo", async ({ page }) => {
  await create(page, "Setup field");
  const dialog = await openSetup(page);
  const field = dialog.getByRole("textbox", { name: "Page header text" });
  await field.click();
  await page.keyboard.type("Siegel");
  await page.keyboard.press("ControlOrMeta+z");
  // The browser's own undo shortens the text (it may undo in chunks); the project undo would empty it whole.
  await expect(field).not.toHaveValue("Siegel");
  await expect(field).toBeFocused();
});
