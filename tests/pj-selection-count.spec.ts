import { test, expect, type Page } from "@playwright/test";

// PJ-12: while two or more rows are picked, the Projects page toolbar says "n selected". Five projects, a folder holding two.
// Browser preview storage only, seeded per test.

const ids = ["eeee0001-0000-4000-8000-000000000001", "eeee0002-0000-4000-8000-000000000002", "eeee0003-0000-4000-8000-000000000003",
  "eeee0004-0000-4000-8000-000000000004", "eeee0005-0000-4000-8000-000000000005"];
const titles = ["Alpha", "Bravo", "Charlie", "Delta", "Echo"];

async function seed(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.goto("/");
  await page.evaluate(({ ids, titles }) => {
    ids.forEach((id, i) => {
      const stamp = `2026-0${i + 1}-01T00:00:00.000Z`;
      localStorage.setItem("folio.preview.project." + id, JSON.stringify({ id, title: titles[i], createdAt: stamp, updatedAt: stamp, revision: 1, order: [], entries: [] }));
    });
    localStorage.setItem("folio.workspace.library", JSON.stringify({ sort: "name", reverse: false }));
    localStorage.setItem("folio.preview.library", JSON.stringify({
      version: 1,
      folders: [{ id: "f-essays", name: "Essays", parent: null }],
      placement: { [ids[3]]: "f-essays", [ids[4]]: "f-essays" },
      order: {},
    }));
  }, { ids, titles });
  await page.reload();
  await expect(page.locator(".project-row").first()).toBeVisible();
}

const row = (page: Page, title: string) => page.locator(".project-row").filter({ hasText: title });
const pick = (page: Page, title: string, modifier: "Meta" | "Shift" = "Meta") => row(page, title).locator(".outline-open").click({ modifiers: [modifier] });
const count = (page: Page) => page.locator(".library-selected");
const pickedRows = (page: Page) => page.locator(".outline-row[data-selected]").count();
const neighbours = (page: Page) =>
  page.evaluate(() => {
    const at = (el: Element | null) => {
      const r = el?.getBoundingClientRect();
      return r ? { left: r.left, top: r.top } : null;
    };
    return {
      create: at(document.querySelector(".create-project > button")),
      import: at(document.querySelector(".library-import")),
      search: at(document.querySelector(".library-search-field button")),
      folder: at(document.querySelector('[aria-label="New folder"]')),
    };
  });

for (const size of [{ width: 1240, height: 840 }, { width: 2560, height: 1415 }]) {
  test(`(a)-(g) the count follows the picked rows at ${size.width} x ${size.height}`, async ({ page }, testInfo) => {
    await seed(page, size);

    // (a) nothing picked, then one picked: no count.
    await expect(count(page)).toHaveCount(0);
    await pick(page, "Alpha");
    await expect(page.locator(".outline-row[data-selected]")).toHaveCount(1);
    await expect(count(page)).toHaveCount(0);
    const before = await neighbours(page);

    // (b) three rows: the text is in the toolbar, its number is the number of picked rows, nothing beside it moved.
    await pick(page, "Bravo");
    await pick(page, "Charlie");
    await expect(count(page)).toHaveText("3 selected");
    expect(await pickedRows(page)).toBe(3);
    const during = await neighbours(page);
    for (const key of Object.keys(before) as (keyof typeof before)[]) {
      expect.soft(Math.abs(during[key]!.left - before[key]!.left), `${key} left`).toBeLessThanOrEqual(0.5);
      expect.soft(Math.abs(during[key]!.top - before[key]!.top), `${key} top`).toBeLessThanOrEqual(0.5);
    }
    // The count sits in the toolbar, with the create button.
    const countBox = (await count(page).boundingBox())!;
    const createBox = (await page.locator(".create-project > button").boundingBox())!;
    expect(Math.abs((countBox.y + countBox.height / 2) - (createBox.y + createBox.height / 2))).toBeLessThanOrEqual(createBox.height);

    // (c) arrow keys move focus between rows and leave the count alone.
    await row(page, "Alpha").locator(".outline-open").focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowUp");
    await expect(count(page)).toHaveText("3 selected");
    expect(await pickedRows(page)).toBe(3);

    // (g) counting a row gives it no fill of its own beyond what picking already did: the count text has no background.
    expect(await count(page).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)");

    // (f) the Move menu's title agrees; Escape closes only the menu and the count stays.
    await row(page, "Alpha").click({ button: "right" });
    await page.getByRole("menu").getByRole("menuitem", { name: "Move 3 items to folder…", exact: true }).click();
    await expect(page.getByRole("menu", { name: "Move 3 items to" })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`move-menu-${size.width}x${size.height}.png`) });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(count(page)).toHaveText("3 selected");

    // SHOTS: three picked rows, light and dark.
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: testInfo.outputPath(`three-picked-${scheme}-${size.width}x${size.height}.png`) });
    }
    await page.emulateMedia({ colorScheme: "light" });

    // (d) a picked row inside a collapsed folder leaves the selection, and the count agrees with the rows.
    await page.keyboard.press("Escape");
    await expect(count(page)).toHaveCount(0);
    await pick(page, "Alpha");
    await pick(page, "Bravo");
    await pick(page, "Delta");
    await expect(count(page)).toHaveText("3 selected");
    // A plain click would clear the picks, so the folder is collapsed from the keyboard (Left Arrow on its row).
    await page.locator(".folder-chevron").first().focus();
    await page.keyboard.press("ArrowLeft");
    await expect(row(page, "Delta")).toHaveCount(0);
    await expect(count(page)).toHaveText("2 selected");
    expect(await pickedRows(page)).toBe(2);

    // (e) a search empties the selection and the text goes; clearing the search brings neither back.
    await page.getByRole("button", { name: "Search projects" }).click();
    await page.getByRole("searchbox", { name: "Filter projects by title" }).fill("Char");
    await expect(count(page)).toHaveCount(0);
    expect(await pickedRows(page)).toBe(0);
    await page.getByRole("searchbox", { name: "Filter projects by title" }).fill("");
    await expect(count(page)).toHaveCount(0);
    expect(await pickedRows(page)).toBe(0);
  });
}
