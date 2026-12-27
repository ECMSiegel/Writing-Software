import { expect, test } from "@playwright/test";
import { openResearch, pickKind, savedSource, start } from "./helpers/research";
import { seedSections } from "./helpers/sectionScroll";

const kinds: { name: string; boxes: [string, string, string][]; }[] = [
  { name: "Journal article", boxes: [["Article number", "e0457", "articleNumber"]] },
  { name: "Book chapter", boxes: [["Book title", "Coastal Methods", "container"], ["Publisher", "Harbor Press", "publisher"], ["Year", "2024", "year"], ["Pages", "10-22", "pages"]] },
  { name: "Thesis or dissertation", boxes: [["Institution", "Harbor University", "institution"], ["Year", "2019", "year"], ["Database", "ProQuest", "archive"], ["Database number", "9876543", "archiveLocation"]] },
  { name: "Report", boxes: [["Report number", "21-04", "reportNumber"], ["Publisher", "Harbor Press", "publisher"], ["Institution", "Council", "institution"], ["Year", "2021", "year"]] },
  { name: "Conference work", boxes: [["Meeting", "Estuary Congress", "event"], ["Place", "Lisbon", "eventPlace"], ["Meeting date", "2023-05-06", "eventDate"], ["Proceedings title", "Congress Papers", "container"], ["Publisher", "Harbor Press", "publisher"], ["Year", "2023", "year"]] },
];

for (const { name, boxes } of kinds) {
  test(`${name}: its boxes show, save`, async ({ page }) => {
    await start(page);
    await pickKind(page, name);
    for (const [label, value] of boxes) await page.getByLabel(label, { exact: true }).fill(value);
    const source = await savedSource(page);
    for (const [, value, key] of boxes) expect(source[key]).toBe(value);
  });
}

test("Book shows no new box", async ({ page }) => {
  await start(page);
  await expect(page.getByLabel("Article number")).toHaveCount(0);
});

test("Thesis: type of work, Other opens its own box, and Not published is saved", async ({ page }) => {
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
});

// The boxes the writer sees decide what prints. An import also keeps the full date and a second copy of the site's name.
test("an imported web page: a corrected site name and year print, and an emptied year leaves no date until Undo", async ({ page }) => {
  await page.setViewportSize({ width: 1800, height: 950 });
  await seedSections(page, { count: 1 });
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    project.research = { notes: [], footnotes: [], citationStyle: "apa", sources: [{
      id: "web", kind: "website", title: "Ice", authors: ["Amy Lee"], website: "Original", container: "Original",
      url: "https://example.org/ice", year: "2019", publishedDate: "2019-05-06",
    }] };
    localStorage.setItem(key, JSON.stringify(project));
  });
  await page.reload();
  await openResearch(page);
  await page.locator("button.source-toggle.row").click();
  const reference = page.locator(".citation-previews .citation-preview").nth(2);
  await expect(reference).toHaveText("Lee, A. (2019, May 6). Ice. Original. https://example.org/ice");
  await page.getByLabel("Website name", { exact: true }).fill("Corrected");
  await expect(reference).toHaveText("Lee, A. (2019, May 6). Ice. Corrected. https://example.org/ice");
  const year = page.getByLabel("Published", { exact: true });
  await year.fill("2025");
  await expect(reference).toHaveText("Lee, A. (2025). Ice. Corrected. https://example.org/ice");
  await year.fill("2019");
  await expect(reference).toHaveText("Lee, A. (2019, May 6). Ice. Corrected. https://example.org/ice");
  await page.waitForTimeout(1100); // past the second in which typing is one step of Undo
  await year.fill("");
  await expect(reference).toHaveText("Lee, A. (n.d.). Ice. Corrected. https://example.org/ice");
  expect(await savedSource(page)).not.toHaveProperty("publishedDate");
  await year.blur();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => savedSource(page)).toMatchObject({ year: "2019", publishedDate: "2019-05-06" });
  await expect(reference).toHaveText("Lee, A. (2019, May 6). Ice. Corrected. https://example.org/ice");
});
