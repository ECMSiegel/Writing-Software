import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { tabKey } from "./helpers/tab";

// PJ-6: the words you typed are marked in each result by weight and colour, never a fill.

async function addText(page: Page, text: string) {
  await page.getByRole("textbox", { name: "Writing editor" }).fill(text);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Projects", exact: true }).click();
}

async function addProject(page: Page, title: string, text: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await addText(page, text);
}

async function seed(page: Page) {
  await create(page, "Harbour notes");
  await addText(page, "A Lantern was lit at the old pier.");
  await addProject(page, "Quiet pier", "A lantern near the harbour wall.");
  await addProject(page, "Third", "Lanterns hang from every post.");
}

const search = async (page: Page, word: string) => {
  const button = page.getByRole("button", { name: "Search projects", exact: true });
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  await page.getByRole("searchbox", { name: "Filter projects by title" }).fill(word);
  await expect(page.getByText("Searching…")).toHaveCount(0);
};

test("each result marks the typed word by weight and colour, with no fill", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await seed(page);
  await search(page, "lantern");
  const results = page.locator(".search-result");
  await expect(results).toHaveCount(3);
  const normal = await results.first().locator(".search-result-title").evaluate((el) => getComputedStyle(el).color);
  for (let i = 0; i < 3; i++) {
    const result = results.nth(i);
    const hits = result.locator(".search-hit");
    await expect(hits).toHaveCount(1);
    await expect(hits).toHaveText(/^lantern/i);
    await expect(hits).toHaveCSS("font-weight", "600");
    await expect(hits).toHaveCSS("color", normal);
    await expect(hits).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    const snippet = result.locator(".search-result-snippet");
    await expect(snippet).toHaveCSS("font-weight", "400");
    expect(await snippet.evaluate((el) => getComputedStyle(el).color)).not.toBe(normal);
  }
});

test("a partial word and a padded query mark just what was typed", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await seed(page);
  await search(page, "  lant ");
  const hits = page.locator(".search-result .search-hit");
  await expect(hits).toHaveCount(3);
  for (let i = 0; i < 3; i++) await expect(hits.nth(i)).toHaveText(/^lant$/i);
});

test("one result is one button: Tab lands once per hit and the mark is not a stop", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await seed(page);
  await search(page, "lantern");
  const results = page.locator(".search-result");
  await expect(results).toHaveCount(3);
  await expect(page.locator(".search-hit button, .search-hit a, button .search-hit[tabindex]")).toHaveCount(0);
  await results.first().focus();
  const names: string[] = [];
  for (let i = 0; i < 3; i++) {
    names.push(await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? ""));
    await page.keyboard.press(tabKey(page));
  }
  expect(new Set(names).size).toBe(3);
  expect(names.every((n) => n.startsWith("Open "))).toBe(true);
});

test("a long passage with the match near its end keeps the mark in view at narrow width and opens by keyboard", async ({
  page,
}) => {
  await page.setViewportSize({ width: 862, height: 682 });
  await create(page, "Long passage");
  const filler = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");
  await addText(page, `${filler} and finally the lantern shows.`);
  await search(page, "lantern");
  const result = page.locator(".search-result");
  await expect(result).toHaveCount(1);
  const hit = result.locator(".search-hit");
  await expect(hit).toHaveText("lantern");
  await expect(hit).toBeInViewport();
  await result.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toContainText("finally the lantern shows");
});

for (const size of [{ width: 2560, height: 1415 }, { width: 1240, height: 840 }]) {
  for (const scheme of ["light", "dark"] as const) {
    for (const palette of ["plain", "color"] as const) {
      test(`pictures: three hits ${size.width}x${size.height} ${scheme} ${palette}`, async ({ page }, testInfo) => {
        await page.setViewportSize(size);
        await page.emulateMedia({ colorScheme: scheme });
        await seed(page);
        if (palette === "color") await page.evaluate(() => { document.documentElement.dataset.palette = "color"; });
        await search(page, "lantern");
        await expect(page.locator(".search-hit")).toHaveCount(3);
        await page.screenshot({ path: testInfo.outputPath(`marks-${size.width}-${scheme}-${palette}.png`) });
      });
    }
  }
}
