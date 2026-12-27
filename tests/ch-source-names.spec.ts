import { expect, test, type Page } from "@playwright/test";
import { openResearch, pickKind, savedSource, start } from "./helpers/research";
import { create } from "./pages-helpers";
import { backTabKey } from "./helpers/tab";

const names = async (page: Page) => (await page.locator(".source-add-names button").allTextContents()).sort();

test("translator, organization author and Remove", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "Add translator", exact: true }).click();
  await page.getByLabel("translator 1 given name").fill("Mara");
  await page.getByLabel("translator 1 family name").fill("Lind");
  let source = await savedSource(page);
  expect(source.creators).toEqual([{ role: "translator", given: "Mara", family: "Lind" }]);
  await page.getByRole("button", { name: "Add organisation author", exact: true }).click();
  await page.getByLabel("author 2 organisation or literal name").fill("Harbor Trust");
  source = await savedSource(page);
  expect(source.creators[1]).toEqual({ role: "author", literal: "Harbor Trust", organization: true });
  expect(source.authors).toEqual(["Harbor Trust"]);
  await page.getByRole("button", { name: "Remove Translator 1", exact: true }).click();
  source = await savedSource(page);
  expect(source.creators).toHaveLength(1);
  await expect(page.getByLabel("translator 1 given name")).toHaveCount(0);
  // removing the last author leaves the plain authors list as it was, and the Authors box returns
  await page.getByRole("button", { name: "Remove Author 1", exact: true }).click();
  source = await savedSource(page);
  expect(source.creators).toEqual([]);
  expect(source.authors).toEqual(["Harbor Trust"]);
  await expect(page.getByLabel("Authors", { exact: true })).toBeVisible();
});

test("organization drop-down on a literal row", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "Add organisation author", exact: true }).click();
  await page.getByRole("button", { name: "Author 1 name type", exact: true }).click();
  await page.getByRole("option", { name: "Person", exact: true }).click();
  expect((await savedSource(page)).creators[0].organization).toBeUndefined();
});

test("buttons by kind", async ({ page }) => {
  await start(page);
  const org = "Add organisation author";
  expect(await names(page)).toEqual(["Add editor", org, "Add translator"].sort());
  await pickKind(page, "Book chapter");
  expect(await names(page)).toEqual(["Add editor", org, "Add translator"].sort());
  await pickKind(page, "Journal article");
  expect(await names(page)).toEqual([org]);
  await pickKind(page, "Interview");
  expect(await names(page)).toEqual(["Add interviewer", org].sort());
  await pickKind(page, "Media");
  expect(await names(page)).toEqual(["Add director", "Add host", org].sort());
  await page.getByRole("button", { name: "Medium", exact: true }).click();
  await page.getByRole("option", { name: "Podcast", exact: true }).click();
  expect(await names(page)).toEqual(["Add host", org].sort());
  await page.getByRole("button", { name: "Medium", exact: true }).click();
  await page.getByRole("option", { name: "Film", exact: true }).click();
  expect(await names(page)).toEqual(["Add director", org].sort());
});

test("names typed in the Authors box are kept when the first author row is added", async ({ page }) => {
  await start(page);
  await page.getByLabel("Authors", { exact: true }).fill("Ana Reyes");
  const [note, short, listed] = [0, 1, 2].map((i) => page.locator(".citation-zone .citation-preview").nth(i));
  await expect(note).toContainText("Ana Reyes");
  await page.getByRole("button", { name: "Add organisation author", exact: true }).click();
  // A person stays a person: the two halves of the name, as both styles already read the line.
  await expect(page.getByLabel("author 1 given name")).toHaveValue("Ana");
  await expect(page.getByLabel("author 1 family name")).toHaveValue("Reyes");
  await page.getByLabel("author 2 organisation or literal name").fill("Harbor Trust");
  const source = await savedSource(page);
  expect(source.creators).toEqual([{ role: "author", given: "Ana", family: "Reyes" }, { role: "author", literal: "Harbor Trust", organization: true }]);
  expect(source.authors).toEqual(["Ana Reyes", "Harbor Trust"]);
  await expect(note).toContainText("Ana Reyes and Harbor Trust");
  await expect(short).toContainText("Reyes and Harbor Trust");
  await expect(listed).toContainText("Reyes, Ana, and Harbor Trust.");
});

test("choosing Person on an added author row gives the person's two name boxes", async ({ page }) => {
  await start(page);
  await page.getByLabel("Authors", { exact: true }).fill("Ana Reyes");
  await page.getByRole("button", { name: "Add organisation author", exact: true }).click();
  await page.getByRole("button", { name: "Author 2 name type", exact: true }).click();
  await page.getByRole("option", { name: "Person", exact: true }).click();
  await page.getByLabel("author 2 given name").fill("Tom");
  await page.getByLabel("author 2 family name").fill("Fox");
  expect((await savedSource(page)).creators[1]).toEqual({ role: "author", given: "Tom", family: "Fox" });
  await expect(page.locator(".citation-zone .citation-preview").nth(1)).toContainText("Reyes and Fox");
});

// The Authors box cannot tell an organisation from a person, so the row it becomes lets the writer say.
test("an organisation typed in the Authors box can be made one on its row", async ({ page }) => {
  await start(page);
  await page.getByLabel("Authors", { exact: true }).fill("World Health Organization");
  await page.getByRole("button", { name: "Add organisation author", exact: true }).click();
  await page.getByLabel("author 2 organisation or literal name").fill("City Council");
  await page.getByRole("button", { name: "Author 1 name type", exact: true }).click();
  await page.getByRole("option", { name: "Organisation", exact: true }).click();
  const source = await savedSource(page);
  expect(source.creators[0]).toEqual({ role: "author", literal: "World Health Organization", organization: true });
  expect(source.authors).toEqual(["World Health Organization", "City Council"]);
  await expect(page.locator(".citation-zone .citation-preview").nth(1)).toContainText("World Health Organization and City Council");
});

test("an added editor has the person's two name boxes", async ({ page }) => {
  await start(page);
  await pickKind(page, "Book");
  await page.getByRole("button", { name: "Add editor", exact: true }).click();
  await page.getByLabel("Editor 1 given name").fill("Tom");
  await page.getByLabel("Editor 1 family name").fill("Fox");
  await page.getByLabel("Publisher", { exact: true }).fill("Press");
  await page.getByLabel("Year", { exact: true }).fill("2020");
  expect((await savedSource(page)).creators).toEqual([{ role: "editor", given: "Tom", family: "Fox" }]);
  await expect(page.locator(".citation-zone .citation-preview").nth(2)).toContainText("Fox, Tom, ed.");
});

// Editors added before this were saved as one name, as an import's `literal` still is.
test("a name saved in one box shows Choose, and choosing Person splits it", async ({ page }) => {
  await create(page, "One-name editor");
  await openResearch(page);
  await page.getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({ name: "one.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify([{ type: "book", title: "Reefs", editor: [{ literal: "Tom Fox" }] }])) });
  await page.getByRole("button", { name: "Add sources" }).click();
  await page.locator(".source-toggle").click();
  const type = page.getByRole("button", { name: "Editor 1 name type", exact: true });
  await expect(type).toHaveText("Choose");
  await type.click();
  await page.getByRole("option", { name: "Person", exact: true }).click();
  await expect(page.getByLabel("Editor 1 family name")).toHaveValue("Fox");
  expect((await savedSource(page)).creators).toEqual([{ role: "editor", given: "Tom", family: "Fox" }]);
});

test("the Add row spans the whole form", async ({ page }) => {
  await start(page);
  await pickKind(page, "Book");
  const row = (await page.locator(".source-add-names").boundingBox())!;
  const form = (await page.locator(".research-fields").filter({ has: page.locator(".source-add-names") }).boundingBox())!;
  expect(Math.abs(row.x - form.x)).toBeLessThan(1);
  expect(Math.abs(row.width - form.width)).toBeLessThan(1);
});

test("keyboard: Remove Translator 1 is one Shift+Tab back from the translator's given name", async ({ page }) => {
  await start(page);
  await pickKind(page, "Book chapter");
  await page.getByRole("button", { name: "Add translator", exact: true }).click();
  // RS-5: Remove sits on the title line before the name fields, so it is one Shift+Tab back from the given name.
  await page.getByLabel("translator 1 given name").focus();
  await page.keyboard.press(backTabKey(page));
  await expect(page.getByRole("button", { name: "Remove Translator 1", exact: true })).toBeFocused();
});
