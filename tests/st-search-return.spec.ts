import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { create } from "./pages-helpers";
import { openSettings } from "./helpers/settings";

// ST-15: in Settings search every result says where it reaches ("This project" or "All projects"); changing a setting
// through a result keeps the list put; clearing the search returns to the tab and row last used.

const SIZES = [[1240, 840], [862, 682]] as const;
const FONTS = ["System", "Futura"] as const;
// A dropdown row on Writing that only the word "bright" finds.
const ROW = '[data-setting="focus.unit"]';

async function openWith(page: Page, font: (typeof FONTS)[number], width: number, height: number) {
  await create(page, `Search return ${font}`);
  await page.setViewportSize({ width, height });
  const dialog = await openSettings(page, "Appearance");
  if (font === "Futura") {
    await page.getByLabel("Interface font", { exact: true }).click();
    await page.getByRole("option", { name: "Futura", exact: true }).click();
  }
  const search = dialog.getByRole("searchbox", { name: "Search settings" });
  const results = dialog.getByRole("region", { name: "Search results" });
  return { dialog, search, results };
}
const tabSelected = (dialog: ReturnType<Page["locator"]>, name: string) =>
  expect(dialog.getByRole("tab", { name, exact: true })).toHaveAttribute("aria-selected", "true");
async function clearByBackspace(search: ReturnType<Page["locator"]>) {
  await search.focus();
  await search.press("ControlOrMeta+a");
  await search.press("Backspace");
  await expect(search).toHaveValue("");
}
const inView = async (row: ReturnType<Page["locator"]>, panel: ReturnType<Page["locator"]>) => {
  const r = (await row.boundingBox())!;
  const p = (await panel.boundingBox())!;
  return r.y >= p.y - 0.5 && r.y + r.height <= p.y + p.height + 0.5;
};

async function checkSearchScope(page: Page, testInfo: TestInfo, font: (typeof FONTS)[number], width: number, height: number) {
  const { dialog, search, results } = await openWith(page, font, width, height);
  const marked = async (query: string) => {
    await search.fill(query);
    await expect(results).toBeVisible();
    const rows = results.locator("[data-setting]");
    expect(await rows.count()).toBeGreaterThan(0);
    for (let i = 0; i < (await rows.count()); i++) {
      await expect(rows.nth(i).locator(".settings-reach"), `row ${i} of "${query}" says its scope`).toHaveText(/^(This project|All projects)$/);
    }
  };
  // One project's row and every project's, under the same tab.
  await marked("ignore");
  await expect(results.locator('[data-setting="prose.projectIgnore"] .settings-reach')).toHaveText("This project");
  const writingMarks = results.getByRole("heading", { name: "Writing", exact: true }).locator("xpath=..").locator(".settings-reach");
  // The marks stand flush right, and the two words differ in length, so the right edge is the shared one.
  const writingMarkEdges = await writingMarks.evaluateAll((marks) => marks.map((mark) => mark.getBoundingClientRect().right));
  expect(writingMarkEdges.length, "Writing has scope marks").toBeGreaterThan(1);
  expect(
    Math.max(...writingMarkEdges) - Math.min(...writingMarkEdges),
    "every Writing result scope mark shares one right edge",
  ).toBeLessThanOrEqual(1);
  await search.fill("typeface"); // only a block answers, so there is no row to walk
  const block = results.getByRole("button", { name: "Interface font", exact: true });
  await expect(block).toBeVisible();
  await expect(block.locator("xpath=..").locator(".settings-reach")).toHaveText("All projects");
  await marked("bright");
  await expect(results.locator(ROW).locator(".settings-reach")).toHaveText("All projects");
  const lines = await results.locator(`${ROW} .settings-label`).evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
  });
  expect(lines, "Keep bright stays on one line").toBe(1);
  await page.mouse.move(0, 0);
  await page.screenshot({ path: testInfo.outputPath(`st15-results-${font}-${width}x${height}.png`) });
  await clearByBackspace(search);
  await tabSelected(dialog, "Appearance");
  await expect(dialog.getByRole("tabpanel")).not.toContainText("All projects");
}

const SCOPE_SIZES = [[2560, 1415], ...SIZES] as const;
for (const font of FONTS) for (const [width, height] of SCOPE_SIZES) {
  const at = `${font} at ${width} x ${height}`;
  test(`(a) every result says its scope, app rows only in search (${at})`, async ({ page }, testInfo) => {
    await checkSearchScope(page, testInfo, font, width, height);
  });
}

// J9: answers first, then what leads elsewhere, then what only an explanation says.
test("(h) what only an explanation says stands below the answers, under its own heading", async ({ page }) => {
  const { search, results } = await openWith(page, "System", 1240, 840);
  await search.fill("page");
  const parts = [
    results.locator('[data-setting="page.colour"]'),
    results.getByRole("button", { name: "Page view -- in Document setup", exact: true }),
    results.getByRole("heading", { name: "Mentioned in a description", exact: true }),
    results.locator('[data-setting="general.launch"]'),
  ];
  const tops: number[] = [];
  for (const part of parts) {
    await expect(part).toBeVisible();
    tops.push((await part.boundingBox())!.y);
  }
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
});

for (const how of ["click", "Enter"] as const) {
  test(`(i) a row that points elsewhere closes Settings and shows the place (${how})`, async ({ page }) => {
    const { dialog, search, results } = await openWith(page, "System", 1240, 840);
    await expect(page.locator(".research-aside")).toHaveCount(0);
    await search.fill("citation");
    const pointer = results.getByRole("button", { name: "Citation style -- in Research", exact: true });
    if (how === "click") await pointer.click();
    else await pointer.press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect(page.locator(".research-aside")).toBeVisible();
  });
}

for (const font of FONTS) for (const [width, height] of SIZES) {
  const at = `${font} at ${width} x ${height}`;
  test.describe(at, () => {
    test(`(b) changing a setting through its result keeps the list put (${at})`, async ({ page }) => {
      const { search, results } = await openWith(page, font, width, height);
      await search.fill("bright");
      const row = results.locator(ROW);
      await expect(row).toBeVisible();
      const scroll = await results.evaluate((el) => el.scrollTop);
      const top = (await row.boundingBox())!.y;
      await row.getByRole("button").first().click();
      await page.getByRole("option").nth(1).click();
      await expect(results.locator(ROW)).toBeVisible();
      expect(await results.evaluate((el) => el.scrollTop)).toBeLessThanOrEqual(scroll + 1);
      expect(Math.abs((await results.locator(ROW).boundingBox())!.y - top)).toBeLessThanOrEqual(1);
      await expect(search).toHaveValue("bright");
    });

    test(`(c) clearing by Backspace returns to the row last used, focus stays in the field; (g) again (${at})`, async ({ page }, testInfo) => {
      const { dialog, search, results } = await openWith(page, font, width, height);
      for (const round of [1, 2]) {
        if (round === 1) {
          await search.fill("bright");
          await results.locator(`${ROW} .settings-label`).click();
        } else {
          await search.fill("bright"); // nothing used this time: the remembered row comes back
        }
        await clearByBackspace(search);
        await tabSelected(dialog, "Writing");
        const panel = dialog.getByRole("tabpanel");
        await expect(dialog.locator(ROW)).toBeVisible();
        await expect.poll(() => inView(dialog.locator(ROW), panel), { message: `round ${round}: the row is in view` }).toBe(true);
        await expect(search).toBeFocused();
        if (round === 1) await page.screenshot({ path: testInfo.outputPath(`st15-landed-${font}-${width}x${height}.png`) });
        await dialog.getByRole("tab", { name: "Appearance", exact: true }).click();
      }
    });

    test(`(d) Escape with words typed clears the field and moves focus to the row; a second Escape closes Settings (${at})`, async ({ page }) => {
      const { dialog, search, results } = await openWith(page, font, width, height);
      await search.fill("bright");
      await results.locator(`${ROW} .settings-label`).click();
      await search.focus();
      await search.press("Escape");
      await expect(dialog).toBeVisible();
      await expect(search).toHaveValue("");
      await tabSelected(dialog, "Writing");
      const first = dialog.locator(ROW).getByRole("button").first();
      await expect(first).toBeFocused();
      expect(await inView(dialog.locator(ROW), dialog.getByRole("tabpanel"))).toBe(true);
      // The field is empty now: its own Escape closes Settings as today.
      await search.focus();
      await search.press("Escape");
      await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
    });

    test(`(e) clearing when no row was used brings the tab back and focuses nothing else; (f) a tab chosen while searching just opens (${at})`, async ({ page }) => {
      const { dialog, search } = await openWith(page, font, width, height);
      await search.fill("bright");
      await clearByBackspace(search);
      await tabSelected(dialog, "Appearance");
      await expect(search).toBeFocused();
      // (f): with a row remembered, a chosen tab still just opens that tab.
      await search.fill("bright");
      await dialog.getByRole("region", { name: "Search results" }).locator(`${ROW} .settings-label`).click();
      await dialog.getByRole("tab", { name: "General", exact: true }).click();
      await tabSelected(dialog, "General");
      await expect(search).toHaveValue("");
    });
  });
}

// Pictures. Question: "Can I tell for each result whether it changes this project or every project, and did clearing
// return to the row I used?" The results for "bright", then the tab landed on after clearing; light and dark.
for (const [width, height] of [[2560, 1415], [1240, 840], [862, 682]] as const) {
  test(`ST-15 shots: results for "bright" and the tab after clearing at ${width} x ${height}`, async ({ page }, testInfo) => {
    const { search, results } = await openWith(page, "System", width, height);
    await search.fill("bright");
    await results.locator(`${ROW} .settings-label`).click();
    await page.mouse.move(0, 0);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: testInfo.outputPath(`st15-results-${width}x${height}-${scheme}.png`) });
    }
    await clearByBackspace(search);
    await page.waitForTimeout(300);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: testInfo.outputPath(`st15-after-clear-${width}x${height}-${scheme}.png`) });
    }
  });
}

// J9 pictures, taken only when J9_SHOTS names a folder.
for (const [width, height] of [[1440, 900], [2560, 1440]] as const) {
  test(`J9 shots: answers, a pointer and mentions, and the Shortcuts tab at ${width} x ${height}`, async ({ page }, testInfo) => {
    const folder = process.env.J9_SHOTS;
    test.skip(!folder, "set J9_SHOTS to take them");
    const { dialog, search, results } = await openWith(page, "System", width, height);
    const shot = async (name: string) => {
      await page.mouse.move(0, 0);
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.screenshot({ path: `${folder}/${testInfo.project.use.browserName ?? process.env.PW_BROWSER}-${width}x${height}-${name}-${scheme}.png` });
      }
    };
    for (const query of ["citation", "margin", "throughout"]) {
      await search.fill(query);
      await expect(results).toBeVisible();
      await shot(`search-${query}`);
    }
    await search.fill("");
    await dialog.getByRole("tab", { name: "Shortcuts", exact: true }).click();
    await shot("shortcuts");
    await dialog.getByLabel("Filter shortcuts").fill("cross out");
    await shot("shortcuts-filter");
  });
}
