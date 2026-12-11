import { expect, test, type Page } from "@playwright/test";

async function start(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Source boxes A");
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
const hint = "This source type retains its imported fields";

const kinds: { name: string; boxes: [string, string, string][]; }[] = [
  { name: "Journal article", boxes: [["Article number", "e0457", "articleNumber"]] },
  { name: "Book chapter", boxes: [["Book title", "Coastal Methods", "container"], ["Publisher", "Harbor Press", "publisher"], ["Year", "2024", "year"], ["Pages", "10-22", "pages"]] },
  { name: "Thesis or dissertation", boxes: [["Institution", "Harbor University", "institution"], ["Year", "2019", "year"], ["Database", "ProQuest", "archive"], ["Database number", "9876543", "archiveLocation"]] },
  { name: "Report", boxes: [["Report number", "21-04", "reportNumber"], ["Publisher", "Harbor Press", "publisher"], ["Institution", "Council", "institution"], ["Year", "2021", "year"]] },
  { name: "Conference work", boxes: [["Meeting", "Estuary Congress", "event"], ["Place", "Lisbon", "eventPlace"], ["Meeting date", "2023-05-06", "eventDate"], ["Proceedings title", "Congress Papers", "container"], ["Publisher", "Harbor Press", "publisher"], ["Year", "2023", "year"]] },
];

const shotKinds = [["Book", "book"], ["Journal article", "journal"], ["Book chapter", "chapter"], ["Thesis or dissertation", "thesis"], ["Report", "report"], ["Conference work", "conference"]] as const;

for (const { name, boxes } of kinds) {
  test(`${name}: its boxes show, save, and the old hint is gone`, async ({ page }) => {
    await start(page);
    await pickKind(page, name);
    for (const [label, value] of boxes) await page.getByLabel(label, { exact: true }).fill(value);
    await expect(page.getByText(hint)).toHaveCount(0);
    const source = await savedSource(page);
    for (const [, value, key] of boxes) expect(source[key]).toBe(value);
  });
}

test("Book shows no new box and no old hint", async ({ page }) => {
  await start(page);
  await expect(page.getByText(hint)).toHaveCount(0);
  await expect(page.getByLabel("Article number")).toHaveCount(0);
});

test("Thesis: type of work, Other opens its own box, and Not published is saved", async ({ page }, testInfo) => {
  await start(page);
  await pickKind(page, "Thesis or dissertation");
  await page.getByRole("button", { name: "Type of work", exact: true }).click();
  await page.getByRole("option", { name: "PhD diss.", exact: true }).click();
  expect((await savedSource(page)).genre).toBe("PhD diss.");
  await page.getByRole("button", { name: "Type of work", exact: true }).click();
  await page.getByRole("option", { name: "Master's thesis", exact: true }).click();
  expect((await savedSource(page)).genre).toBe("master's thesis");
  await expect(page.getByLabel("Type of work (your words)")).toHaveCount(0);
  await page.getByRole("button", { name: "Type of work", exact: true }).click();
  await page.getByRole("option", { name: "Other", exact: true }).click();
  await page.getByLabel("Type of work (your words)").fill("senior essay");
  expect((await savedSource(page)).genre).toBe("senior essay");
  await page.getByRole("button", { name: "Not published", exact: true }).click();
  await page.getByRole("option", { name: "Not published", exact: true }).click();
  expect((await savedSource(page)).unpublished).toBe(true);
  // keyboard path: the Not published control takes focus and opens from the keyboard
  await page.getByRole("button", { name: "Not published", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option", { name: "Published", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.screenshot({ path: testInfo.outputPath("thesis-keyboard-focus.png") });
});

test("each kind's form in light and dark, at three widths", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await start(page);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: scheme === "dark" ? "reduce" : "no-preference" });
    for (const width of [900, 1280, 1600]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [name, file] of shotKinds) {
        await pickKind(page, name);
        await expect(page.locator(".dropdown-menu")).toHaveCount(0); // the closing menu is not in the shot
        await page.locator(".research-panel").screenshot({ path: testInfo.outputPath(`${file}-${scheme}-${width}.png`) });
      }
    }
  }
});
