import { expect, test, type Page } from "@playwright/test";

async function start(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Source boxes B");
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
async function pick(page: Page, control: string, option: string) {
  await page.getByRole("button", { name: control, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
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
const texts = async (page: Page, boxes: [string, string, string][]) => {
  for (const [label, value] of boxes) await page.getByLabel(label, { exact: true }).fill(value);
  await expect(page.getByText(hint)).toHaveCount(0);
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

async function shootForm(page: Page, path: string) {
  await expect(page.locator(".dropdown-menu")).toHaveCount(0); // the closing menu is not in the shot
  const form = page.locator(".source-body").first();
  await form.scrollIntoViewIfNeeded();
  await form.screenshot({ path });
}

test("each later kind's form in light and dark, at three widths, with keyboard focus", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await start(page);
  const kinds = ["Newspaper article", "Interview", "Media", "Other"];
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: scheme === "dark" ? "reduce" : "no-preference" });
    for (const width of [900, 1280, 1600]) {
      // Tall enough that the whole source form is on screen; the shot is the form itself, every box of the kind.
      await page.setViewportSize({ width, height: 1800 });
      for (const kind of kinds) {
        await pickKind(page, kind);
        await shootForm(page, testInfo.outputPath(`${kind.split(" ")[0].toLowerCase()}-${scheme}-${width}.png`));
      }
    }
  }
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: scheme === "dark" ? "reduce" : "no-preference" });
    await page.setViewportSize({ width: 1280, height: 1800 });
    await pickKind(page, "Media");
    await pick(page, "Medium", "Podcast");
    await shootForm(page, testInfo.outputPath(`media-podcast-${scheme}-1280.png`));
  }
  await pickKind(page, "Interview");
  await page.getByRole("button", { name: "Medium", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option", { name: "Audio", exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("interview-keyboard-focus.png") });
  await page.keyboard.press("Escape");
});
