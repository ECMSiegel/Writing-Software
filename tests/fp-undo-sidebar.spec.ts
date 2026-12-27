import { test, expect } from "@playwright/test";
import { deleteFromSidebar, row, setup, titles } from "./helpers/sidebarUndo";

// FP12: Cmd+Z after deleting or duplicating a section from the sidebar, with no click in the editor.
test("(a) delete a section from the sidebar, then Cmd+Z", async ({ page }) => {
  const editor = await setup(page, "Undo sidebar");
  await deleteFromSidebar(page, "Cee");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(titles(page)).toHaveText(["Opening", "Bee", "Cee"]);
  await row(page, "Cee").click();
  await expect(editor).toContainText("Cee words.");
});

test("(b) delete, click another section's row, then Cmd+Z", async ({ page }) => {
  const editor = await setup(page, "Undo sidebar");
  await deleteFromSidebar(page, "Cee");
  await row(page, "Bee").click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(titles(page)).toHaveText(["Opening", "Bee", "Cee"]);
  await row(page, "Cee").click();
  await expect(editor).toContainText("Cee words.");
});

test("(c) duplicate a section from the sidebar, then Cmd+Z", async ({ page }) => {
  await setup(page, "Undo sidebar");
  await row(page, "Bee").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();
  await expect(titles(page)).toHaveText(["Opening", "Bee", "Bee copy", "Cee"]);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(titles(page)).toHaveText(["Opening", "Bee", "Cee"]);
});
