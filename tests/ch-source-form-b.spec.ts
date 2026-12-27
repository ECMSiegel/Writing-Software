import { expect, test, type Page } from "@playwright/test";
import { pickKind, savedSource, start } from "./helpers/research";

async function pick(page: Page, control: string, option: string) {
  await page.getByRole("button", { name: control, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}
const texts = async (page: Page, boxes: [string, string, string][]) => {
  for (const [label, value] of boxes) await page.getByLabel(label, { exact: true }).fill(value);
  const source = await savedSource(page);
  for (const [, value, key] of boxes) expect(source[key]).toBe(value);
  return source;
};

test("Newspaper: boxes show and save; Magazine choice is stored", async ({ page }) => {
  await start(page);
  await pickKind(page, "Newspaper article");
  await texts(page, [["Publication", "Harbor Times", "container"], ["Date", "2025-05-06", "publishedDate"], ["Section", "Metro", "section"]]);
  await pick(page, "Magazine", "Magazine");
  expect((await savedSource(page)).periodicalKind).toBe("magazine");
  await pick(page, "Magazine", "Newspaper");
  expect((await savedSource(page)).periodicalKind).toBeUndefined();
});

test("Interview: boxes show and save, Not published and Medium are stored", async ({ page }) => {
  await start(page);
  await pickKind(page, "Interview");
  await texts(page, [["Programme or publication", "Morning Talk", "container"], ["Broadcaster or publisher", "Harbor Radio", "publisher"], ["Date", "2024-03-02", "publishedDate"], ["Place", "Lisbon", "eventPlace"], ["Length", "37:58", "duration"]]);
  await pick(page, "Medium", "Audio");
  await pick(page, "Not published (I did this interview)", "Not published");
  const source = await savedSource(page);
  expect(source.medium).toBe("audio");
  expect(source.unpublished).toBe(true);
});

test("Media: the date box follows the medium; season and episode only for a podcast", async ({ page }) => {
  await start(page);
  await pickKind(page, "Media");
  await expect(page.getByLabel("Season", { exact: true })).toHaveCount(0);
  await pick(page, "Medium", "Video");
  await texts(page, [["Show, series or platform", "Harbor TV", "container"], ["Event", "Opening night", "event"], ["Place", "Lisbon", "eventPlace"], ["Date", "2023-05-06", "eventDate"], ["Length", "9 min., 15 sec.", "duration"], ["Company", "Harbor Studios", "publisher"]]);
  await pick(page, "Medium", "Podcast");
  await expect(page.getByLabel("Date", { exact: true })).toHaveCount(0);
  await texts(page, [["Release date", "2024-01-09", "publishedDate"], ["Season", "2", "season"], ["Episode", "5", "episode"]]);
  await pick(page, "Medium", "Film");
  await expect(page.getByLabel("Season", { exact: true })).toHaveCount(0);
  await texts(page, [["Year", "1999", "year"]]);
  expect((await savedSource(page)).medium).toBe("film");
});

test("Other: boxes show and save, with Not published", async ({ page }) => {
  await start(page);
  await pickKind(page, "Other");
  await texts(page, [["Container title", "Box of letters", "container"], ["Publisher", "Harbor Press", "publisher"], ["Year", "1950", "year"], ["Type of work", "letter", "genre"], ["Archive", "Harbor Archive", "archive"], ["Archive number", "Box 4", "archiveLocation"]]);
  await pick(page, "Not published", "Not published");
  expect((await savedSource(page)).unpublished).toBe(true);
});

test("Interview: the Medium button opens its list from the keyboard", async ({ page }) => {
  await start(page);
  await pickKind(page, "Interview");
  await page.getByRole("button", { name: "Medium", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option", { name: "Audio", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
});
