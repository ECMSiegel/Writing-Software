import { test, expect, type Page } from "@playwright/test";

// FP12: Cmd+Z after deleting or duplicating a section from the sidebar, with no click in the editor.
async function createProject(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Undo sidebar");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}
async function addSection(page: Page, title: string, text: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("textbox", { name: "Writing editor" }).fill(text);
}
const row = (page: Page, title: string) =>
  page.locator('.sidebar-groups [data-group="manuscript"] .entry-row').filter({ hasText: title });
const titles = (page: Page) => page.locator('.sidebar-groups [data-group="manuscript"] .entry-row .entry-main > span');

async function setup(page: Page) {
  await createProject(page);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Opening words.");
  await addSection(page, "Bee", "Bee words.");
  await addSection(page, "Cee", "Cee words.");
  await expect(titles(page)).toHaveText(["Opening", "Bee", "Cee"]);
  return editor;
}
async function deleteFromSidebar(page: Page, title: string) {
  await row(page, title).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  const confirm = page.getByRole("dialog").getByRole("button", { name: /^Delete/ });
  if (await confirm.count()) await confirm.first().click();
  await expect(titles(page)).not.toContainText([title]);
}

test("(a) delete a section from the sidebar, then Cmd+Z", async ({ page }) => {
  const editor = await setup(page);
  await deleteFromSidebar(page, "Cee");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(titles(page)).toHaveText(["Opening", "Bee", "Cee"]);
  await row(page, "Cee").click();
  await expect(editor).toContainText("Cee words.");
});

test("(b) delete, click another section's row, then Cmd+Z", async ({ page }) => {
  const editor = await setup(page);
  await deleteFromSidebar(page, "Cee");
  await row(page, "Bee").click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(titles(page)).toHaveText(["Opening", "Bee", "Cee"]);
  await row(page, "Cee").click();
  await expect(editor).toContainText("Cee words.");
});

test("(c) duplicate a section from the sidebar, then Cmd+Z", async ({ page }) => {
  await setup(page);
  await row(page, "Bee").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();
  await expect(titles(page)).toHaveText(["Opening", "Bee", "Bee copy", "Cee"]);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(titles(page)).toHaveText(["Opening", "Bee", "Cee"]);
});
