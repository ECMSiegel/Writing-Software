import { expect, test, type Locator, type Page } from "@playwright/test";
import { defaultDocumentSettings } from "../src/research/types";
import { openSettings } from "./helpers/settings";
import { chooseSetup, closeDocumentSetup, openDocumentSetup, setupRow } from "./helpers/documentSetup";
import { create } from "./pages-helpers";

// J7: Settings > General > New projects holds the templates of one's own in one row.

const LONG = "A very long template name for a doctoral thesis with many chapters, several appendices and a list of figures";
const template = (id: string, name: string) => ({
  id, name, description: "Your saved section structure and document settings.", custom: true, settings: defaultDocumentSettings,
  sections: ["Introduction", "Body"].map((title) => ({ title, content: { type: "doc", content: [{ type: "paragraph" }] } })),
});
const FOUR = [template("a", "Alpha"), template("b", "Bravo"), template("c", LONG), template("d", "Delta")];

/** Before the app starts, and only on the first load: a reload keeps what the test did. */
const seed = (page: Page, templates: unknown[]) =>
  page.addInitScript((value) => {
    if (!localStorage.getItem("personal-word.templates")) localStorage.setItem("personal-word.templates", value);
  }, JSON.stringify(templates));

const saved = (page: Page) =>
  page.evaluate(() => (JSON.parse(localStorage.getItem("personal-word.templates") ?? "[]") as { name: string }[]).map((t) => t.name));
const list = (dialog: Locator) => dialog.getByRole("button", { name: "My templates", exact: true });
const removeButton = (dialog: Locator) => dialog.getByRole("button", { name: "Delete template", exact: true });
const addButton = (dialog: Locator) => dialog.getByRole("button", { name: "Make one from this project", exact: true });
async function choose(page: Page, dialog: Locator, name: string) {
  await list(dialog).click();
  await page.getByRole("option", { name, exact: true }).click();
}

async function projectsPageSettings(page: Page) {
  await page.goto("/");
  return openSettings(page, "General");
}

test("one row holds the templates: the list of one's own, and Delete beside it", async ({ page }) => {
  await seed(page, FOUR);
  await create(page, "One row");
  const dialog = await openSettings(page, "General");
  const labels = (group: string) => dialog.locator(`[data-group="general:${group}"] .settings-label`);
  await expect(labels("New projects")).toHaveText(["Blank projects", "My templates"]);
  await expect(labels("All my settings")).toHaveText(["Another Mac", "Start over"]);
  await list(dialog).click();
  const options = await page.getByRole("option").allTextContents();
  expect(options).toEqual(["Alpha", "Bravo", LONG, "Delta"]);
  await page.keyboard.press("Escape");
  await choose(page, dialog, LONG);
  await expect(removeButton(dialog)).toBeEnabled();
});

test("Delete removes the chosen template and Undo puts it back", async ({ page }) => {
  await seed(page, FOUR);
  await create(page, "Delete one");
  const dialog = await openSettings(page, "General");
  await choose(page, dialog, "Bravo");
  await removeButton(dialog).click();
  await expect.poll(() => saved(page)).toEqual(["Alpha", LONG, "Delta"]);
  await expect(list(dialog)).toHaveText("Alpha");
  await expect(dialog.getByRole("status").filter({ hasText: "Deleted the Bravo template." })).toBeVisible();
  await dialog.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(() => saved(page)).toEqual(["Alpha", LONG, "Delta", "Bravo"]);
  await expect(list(dialog)).toHaveText("Bravo");
  await removeButton(dialog).click();
  await page.reload();
  await expect.poll(() => saved(page)).toEqual(["Alpha", LONG, "Delta"]);
});

test("with no project open the list works and adding is off", async ({ page }) => {
  await seed(page, FOUR.slice(0, 2));
  const dialog = await projectsPageSettings(page);
  await choose(page, dialog, "Alpha");
  await removeButton(dialog).click();
  await expect.poll(() => saved(page)).toEqual(["Bravo"]);
  // With the last one the list and its Delete go; Undo stays.
  await removeButton(dialog).click();
  await expect(list(dialog)).toHaveCount(0);
  await expect(removeButton(dialog)).toHaveCount(0);
  await dialog.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(list(dialog)).toHaveText("Bravo");
  await expect(addButton(dialog)).toBeDisabled();
});

test("the open project becomes a template, and is the one the list then shows", async ({ page }) => {
  await create(page, "First template");
  const dialog = await openSettings(page, "General");
  // No template of one's own, no list.
  await expect(list(dialog)).toHaveCount(0);
  await addButton(dialog).click();
  const ask = page.getByRole("dialog", { name: "Save reusable template" });
  await ask.getByLabel("Template name").fill("From this one");
  await ask.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect.poll(() => saved(page)).toEqual(["From this one"]);
  await expect(list(dialog)).toHaveText("From this one");
});

test("a new project still starts from a template of one's own", async ({ page }) => {
  await seed(page, FOUR.slice(0, 1));
  const titles = (title: string) =>
    page.evaluate((wanted) => {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith("folio.preview.project.")) continue;
        const project = JSON.parse(localStorage.getItem(key)!);
        if (project.title === wanted) return project.order.map((id: string) => project.entries.find((e: { id: string }) => e.id === id).title);
      }
      return null;
    }, title);
  for (const [name, title, sections] of [["Alpha", "From mine", ["Introduction", "Body"]]] as const) {
    await page.goto("/");
    await page.getByRole("button", { name: "Start new project" }).click();
    await page.getByRole("button", { name, exact: true }).click();
    await page.getByLabel("Project title").fill(title);
    await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await expect.poll(() => titles(title)).toEqual(sections);
  }
});

// F7: the new project was on Letter, with equal margins.
test("a template saved from an A4 project gives A4 and its separate margins", async ({ page }) => {
  await create(page, "The model");
  await openDocumentSetup(page, "paper");
  await chooseSetup(page, "paper", "A4");
  await setupRow(page, "marginsLinked").getByRole("checkbox").setChecked(false);
  const left = setupRow(page, "marginLeft").getByRole("spinbutton");
  await left.fill("4");
  await left.press("Enter");
  await closeDocumentSetup(page);
  const dialog = await openSettings(page, "General");
  await addButton(dialog).click();
  const ask = page.getByRole("dialog", { name: "Save reusable template" });
  await ask.getByLabel("Template name").fill("On A4");
  await ask.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect.poll(() => saved(page)).toEqual(["On A4"]);

  await create(page, "Made from it", "On A4");
  await openDocumentSetup(page, "paper");
  await expect(setupRow(page, "paper").getByRole("button")).toContainText("A4");
  await expect(setupRow(page, "marginLeft").getByRole("spinbutton")).toHaveValue("4");
  await expect(setupRow(page, "marginTop").getByRole("spinbutton")).toHaveValue("2.54");
});
