import { expect, test, type Page } from "@playwright/test";

async function start(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Source names");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A work");
}
async function pickKind(page: Page, kind: string) {
  await page.getByRole("button", { name: "Source type", exact: true }).click();
  await page.getByRole("option", { name: kind, exact: true }).click();
}
async function savedSource(page: Page) {
  await expect(page.locator(".save-status")).toHaveText("Saved");
  const stored = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((key) => key.startsWith("folio.preview.project."))!;
    return localStorage.getItem(key)!;
  });
  return JSON.parse(stored).research.sources[0];
}
const names = async (page: Page) => (await page.locator(".source-add-names button").allTextContents()).sort();

test("translator, organization author and Remove", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "Add translator", exact: true }).click();
  await page.getByLabel("translator 1 given name").fill("Mara");
  await page.getByLabel("translator 1 family name").fill("Lind");
  let source = await savedSource(page);
  expect(source.creators).toEqual([{ role: "translator", given: "Mara", family: "Lind" }]);
  await page.getByRole("button", { name: "Add organization author", exact: true }).click();
  await page.getByLabel("author 2 organization or literal name").fill("Harbor Trust");
  source = await savedSource(page);
  expect(source.creators[1]).toEqual({ role: "author", literal: "Harbor Trust", organization: true });
  expect(source.authors).toEqual(["Harbor Trust"]);
  await page.getByRole("button", { name: "Remove translator 1", exact: true }).click();
  source = await savedSource(page);
  expect(source.creators).toHaveLength(1);
  await expect(page.getByLabel("translator 1 given name")).toHaveCount(0);
  // removing the last author leaves the plain authors list as it was, and the Authors box returns
  await page.getByRole("button", { name: "Remove author 1", exact: true }).click();
  source = await savedSource(page);
  expect(source.creators).toEqual([]);
  expect(source.authors).toEqual(["Harbor Trust"]);
  await expect(page.getByLabel("Authors", { exact: true })).toBeVisible();
});

test("organization drop-down on a literal row", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "Add organization author", exact: true }).click();
  await page.getByRole("button", { name: "author 1 name type", exact: true }).click();
  await page.getByRole("option", { name: "Person", exact: true }).click();
  expect((await savedSource(page)).creators[0].organization).toBeUndefined();
});

test("buttons by kind", async ({ page }) => {
  await start(page);
  const org = "Add organization author";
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
  const note = page.locator(".citation-zone .citation-preview").first();
  const bibliography = page.locator(".citation-zone .citation-preview").nth(2);
  await expect(note).toContainText("Ana Reyes");
  console.log(`before: note "${await note.textContent()}" bibliography "${await bibliography.textContent()}"`);
  await page.getByRole("button", { name: "Add organization author", exact: true }).click();
  await expect(page.getByLabel("author 1 organization or literal name")).toHaveValue("Ana Reyes");
  await expect(page.getByRole("button", { name: "author 1 name type", exact: true })).toContainText("Person");
  await page.getByLabel("author 2 organization or literal name").fill("Harbor Trust");
  const source = await savedSource(page);
  expect(source.creators).toEqual([{ role: "author", literal: "Ana Reyes" }, { role: "author", literal: "Harbor Trust", organization: true }]);
  expect(source.authors).toEqual(["Ana Reyes", "Harbor Trust"]);
  await expect(note).toContainText("Ana Reyes and Harbor Trust");
  console.log(`after: note "${await note.textContent()}" bibliography "${await bibliography.textContent()}"`);
});

test("the Add row spans the whole form", async ({ page }) => {
  await start(page);
  for (const kind of ["Book", "Book chapter", "Journal article"]) {
    await pickKind(page, kind);
    const row = (await page.locator(".source-add-names").boundingBox())!;
    const form = (await page.locator(".research-fields").filter({ has: page.locator(".source-add-names") }).boundingBox())!;
    expect(Math.abs(row.x - form.x), kind).toBeLessThan(1);
    expect(Math.abs(row.width - form.width), kind).toBeLessThan(1);
  }
});

test("names rows in light and dark at three widths: rest, hover and keyboard focus", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await start(page);
  await pickKind(page, "Book chapter");
  await page.getByRole("button", { name: "Add translator", exact: true }).click();
  await page.getByLabel("translator 1 given name").fill("Mara");
  await page.getByLabel("translator 1 family name").fill("Lind");
  await page.getByRole("button", { name: "Add organization author", exact: true }).click();
  await page.getByLabel("author 2 organization or literal name").fill("Harbor Trust");
  const firstRow = page.locator(".research-fields > .field-group").first();
  const addRow = page.locator(".source-add-names");
  // The names area: the first name row down to the Add row, all of it inside the window.
  const shot = async (name: string) => {
    const top = (await firstRow.boundingBox())!;
    const bottom = (await addRow.boundingBox())!;
    const clip = { x: top.x - 8, y: top.y - 8, width: top.width + 16, height: bottom.y + bottom.height - top.y + 16 };
    expect(clip.y).toBeGreaterThanOrEqual(0);
    expect(clip.y + clip.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    await page.screenshot({ path: testInfo.outputPath(`${name}.png`), clip });
  };
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: scheme === "dark" ? "reduce" : "no-preference" });
    for (const width of [900, 1280, 1600]) {
      await page.setViewportSize({ width, height: 1000 });
      await firstRow.evaluate((row) => row.scrollIntoView({ block: "center" }));
      await page.mouse.move(0, 0);
      await shot(`names-${scheme}-${width}-rest`);
      await page.getByRole("button", { name: "Remove translator 1", exact: true }).hover();
      await shot(`names-${scheme}-${width}-hover-remove`);
      await page.getByRole("button", { name: "Add translator", exact: true }).hover();
      await shot(`names-${scheme}-${width}-hover-add`);
      await page.mouse.move(0, 0);
      await page.getByLabel("translator 1 family name").focus();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Remove translator 1", exact: true })).toBeFocused();
      await shot(`names-${scheme}-${width}-focus-remove`);
      await page.getByRole("button", { name: "Remove translator 1", exact: true }).blur();
    }
  }
});
