import { expect, test, type Locator, type Page } from "@playwright/test";
import { defaultDocumentSettings } from "../src/research/types";
import { openSettings } from "./helpers/settings";
import { create } from "./pages-helpers";

// J7: Settings > General > My setup lists only the person's own templates.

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
/** The names the list offers, read off its Delete buttons. */
const listed = (dialog: Locator) =>
  dialog.getByRole("button", { name: /^Delete template / }).evaluateAll((buttons) => buttons.map((b) => b.getAttribute("aria-label")!.replace("Delete template ", "")));
const saveButton = (dialog: Locator) => dialog.getByRole("button", { name: "Save current project as template", exact: true });

async function projectsPageSettings(page: Page) {
  await page.goto("/");
  return openSettings(page, "General");
}

test("General lists only the person's own templates", async ({ page }) => {
  await seed(page, FOUR);
  await create(page, "Only mine");
  const dialog = await openSettings(page, "General");
  await expect.poll(() => listed(dialog)).toEqual(["Alpha", "Bravo", LONG, "Delta"]);
  await expect(dialog.locator('[data-group="general:My setup"]').getByRole("heading", { name: "Templates", exact: true })).toBeVisible();
  // A name reads as a setting's name does.
  const look = (el: Element) => [getComputedStyle(el).fontSize, getComputedStyle(el).color];
  expect(await dialog.getByText("Alpha", { exact: true }).evaluate(look)).toEqual(await dialog.locator('[data-setting="template.file"] .settings-label').evaluate(look));
});

test("Delete removes one template and the others stay", async ({ page }) => {
  await seed(page, FOUR);
  await create(page, "Delete one");
  const dialog = await openSettings(page, "General");
  await dialog.getByRole("button", { name: "Delete template Bravo", exact: true }).click();
  await expect.poll(() => listed(dialog)).toEqual(["Alpha", LONG, "Delta"]);
  await expect.poll(() => saved(page)).toEqual(["Alpha", LONG, "Delta"]);
  // The row just above offers what is left, at once.
  await dialog.locator('[data-setting="template.file"]').getByRole("button", { name: /Template to save/ }).click();
  await expect(page.getByRole("option", { name: "Alpha", exact: true })).toBeVisible();
  await expect(page.getByRole("option", { name: "Bravo", exact: true })).toHaveCount(0);
  await page.reload();
  await expect.poll(() => saved(page)).toEqual(["Alpha", LONG, "Delta"]);
});

test("with no project open the list shows, Delete works and Save is off", async ({ page }) => {
  await seed(page, FOUR.slice(0, 2));
  const dialog = await projectsPageSettings(page);
  await expect.poll(() => listed(dialog)).toEqual(["Alpha", "Bravo"]);
  await expect(saveButton(dialog)).toBeDisabled();
  await dialog.getByRole("button", { name: "Delete template Alpha", exact: true }).click();
  await expect.poll(() => listed(dialog)).toEqual(["Bravo"]);
  await expect.poll(() => saved(page)).toEqual(["Bravo"]);
});

test("with no template of one's own, only the heading and Save; Save adds the open project", async ({ page }) => {
  await create(page, "First template");
  const dialog = await openSettings(page, "General");
  const group = dialog.locator('[data-group="general:My setup"]');
  await expect(group.getByRole("heading", { name: "Templates", exact: true })).toBeVisible();
  await expect.poll(() => listed(dialog)).toEqual([]);
  await expect(saveButton(dialog)).toBeEnabled();
  await saveButton(dialog).click();
  const ask = page.getByRole("dialog", { name: "Save reusable template" });
  await ask.getByLabel("Template name").fill("From this one");
  await ask.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect.poll(() => listed(dialog)).toEqual(["From this one"]);
});

test("the Writing tab has no template row", async ({ page }) => {
  await seed(page, FOUR.slice(0, 1));
  await create(page, "No row in Writing");
  const dialog = await openSettings(page, "Writing");
  const panel = dialog.getByRole("tabpanel");
  await expect(panel.locator('[data-group="writing:PDF"]')).toBeVisible();
  // Every built-in name the old list offered, and the person's own.
  await expect.poll(() => panel.locator("strong").allTextContents()).toEqual([]);
  await expect(panel.getByRole("button", { name: /template/i })).toHaveCount(0);
});

for (const where of ["a project", "the Projects page"] as const)
  test(`the search link "Templates" lands on the list, from ${where}`, async ({ page }) => {
    await page.setViewportSize({ width: 850, height: 600 });
    // Folded by the person: the link opens it.
    await page.addInitScript(() => localStorage.setItem("personal-word.settingsFolded", JSON.stringify({ "general:My setup": true })));
    await seed(page, FOUR.slice(0, 1));
    if (where === "a project") await create(page, "Search lands");
    else await page.goto("/");
    const dialog = await openSettings(page, "Storage");
    await dialog.getByRole("searchbox", { name: "Search settings" }).fill("template");
    const link = dialog.getByRole("region", { name: "Search results" }).getByRole("button", { name: "Templates", exact: true });
    // By pointer in one, by key in the other.
    if (where === "a project") await link.press("Enter");
    else await link.click();
    await expect(dialog.getByRole("tab", { name: "General", exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(dialog.getByRole("button", { name: "Delete template Alpha", exact: true })).toBeInViewport({ ratio: 1 });
    await expect(saveButton(dialog)).toBeInViewport({ ratio: 1 });
    // The list's name stands below the group's stuck name, not under it.
    const heading = dialog.getByRole("heading", { name: "Templates", exact: true });
    const stuck = dialog.getByRole("heading", { level: 2, name: "My setup", exact: true });
    await expect.poll(async () => (await heading.boundingBox())!.y - (await stuck.boundingBox())!.y - (await stuck.boundingBox())!.height).toBeGreaterThanOrEqual(0);
    // By key, the group's fold button has the keyboard.
    if (where === "a project") await expect(stuck.getByRole("button")).toBeFocused();
  });

test("a new project still starts from a template of one's own, and from a built-in one", async ({ page }) => {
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
  for (const [name, title, sections] of [["Alpha", "From mine", ["Introduction", "Body"]], ["Chicago", "From built in", null]] as const) {
    await page.goto("/");
    await page.getByRole("button", { name: "Start new project" }).click();
    await page.getByRole("button", { name, exact: true }).click();
    await page.getByLabel("Project title").fill(title);
    await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    if (sections) await expect.poll(() => titles(title)).toEqual(sections);
    else await expect.poll(async () => (await titles(title))?.length).toBeGreaterThan(0);
  }
});
