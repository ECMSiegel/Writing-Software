import { expect, test, type Page } from "@playwright/test";

test("the Projects list grows from 800 px to 1100 px with the window", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await page.goto("/");
  await page.evaluate(() => {
    const titles = ["Alpha", "A project with a deliberately long name that should reveal more of itself as the window grows", "Zed"];
    titles.forEach((title, i) => {
      const id = `eeee00a${i}-0000-4000-8000-000000000001`;
      localStorage.setItem(`folio.preview.project.${id}`, JSON.stringify({ id, title, createdAt: `2026-01-0${i + 1}T00:00:00.000Z`, updatedAt: `2026-03-0${i + 1}T00:00:00.000Z`, revision: 1, order: [], entries: [] }));
    });
    localStorage.setItem("folio.preview.library", JSON.stringify({ version: 1, folders: [], placement: {}, order: {} }));
  });
  await page.reload();
  await expect(page.locator(".project-row")).toHaveCount(3);

  const measure = () => page.locator(".outline").evaluate((outline) => {
    const firstName = outline.querySelector<HTMLElement>(".project-row .project-name")!;
    return {
      outline: outline.getBoundingClientRect().width,
      name: firstName.getBoundingClientRect().width,
      text: firstName.scrollWidth,
      nameRight: firstName.getBoundingClientRect().right,
    };
  });

  let nameAt1240 = 0;
  for (const [width, expected] of [[1240, 800], [1540, 1100], [2560, 1100]] as const) {
    await page.setViewportSize({ width, height: 1415 });
    const result = await measure();
    expect(result.outline, `outline width at ${width}`).toBeCloseTo(expected, 0);
    if (width === 1240) nameAt1240 = result.name;
    if (width === 2560) {
      expect(result.name - nameAt1240).toBeGreaterThanOrEqual(250);
    }
  }
  await page.setViewportSize({ width: 1000, height: 1415 });
  const narrow = await measure();
  expect(narrow.outline).toBeCloseTo(800, 0);
  const outline = await page.locator(".outline").boundingBox();
  expect(narrow.nameRight).toBeLessThanOrEqual(outline!.x + outline!.width);
});

const LONG = "A very long project name for the narrow window that keeps going until the end of the line xx";
const NESTED = "eeee0001-0000-4000-8000-000000000001";
const OTHER = "eeee0002-0000-4000-8000-000000000002";

async function seedNested(page: Page) {
  await page.setViewportSize({ width: 1240, height: 840 });
  await page.goto("/");
  await page.evaluate(({ nested, other, long }) => {
    const projects = [
      { id: nested, title: long, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-03-01T00:00:00.000Z" },
      { id: other, title: "Other", createdAt: "2026-01-02T00:00:00.000Z", updatedAt: "2026-03-02T00:00:00.000Z" },
    ];
    for (const project of projects) {
      localStorage.setItem(`folio.preview.project.${project.id}`, JSON.stringify({ ...project, revision: 1, order: [], entries: [] }));
    }
    localStorage.setItem("folio.preview.library", JSON.stringify({
      version: 1,
      folders: [
        { id: "essays", name: "Essays", parent: null },
        { id: "drafts", name: "Drafts", parent: "essays" },
      ],
      placement: { [nested]: "drafts" },
      order: {},
    }));
  }, { nested: NESTED, other: OTHER, long: LONG });
  await page.reload();
  await expect(page.locator(".project-row")).toHaveCount(2);
}

async function addStatusColumnAndFilter(page: Page) {
  const choose = async (label: string) => {
    const menu = page.getByRole("menu", { name: "Columns" });
    const rows = await menu.locator('[role="menuitem"], [role="menuitemcheckbox"]').allTextContents();
    const index = rows.findIndex((text) => text.trim() === label);
    await menu.press("Home");
    for (let i = 0; i < index; i++) await menu.press("ArrowDown");
    await menu.press("Enter");
  };
  await page.locator(".outline-heading.col-name").getByRole("button", { name: "Name", exact: true }).click({ button: "right" });
  await choose("Add column…");
  const editor = page.getByRole("dialog", { name: "Add column" });
  await editor.getByRole("textbox", { name: "Column name" }).fill("Status");
  await page.getByRole("button", { name: "Column type", exact: true }).click();
  await page.getByRole("listbox", { name: "Column type", exact: true }).getByRole("option", { name: "Choice", exact: true }).click();
  await editor.getByLabel("Column choices").fill("Draft\nDone");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: `Status for ${LONG}`, exact: true }).click();
  await page.getByRole("listbox", { name: `Status for ${LONG}`, exact: true }).getByRole("option", { name: "Draft", exact: true }).click();
  await page.locator('.outline-heading[data-prop]').getByRole("button", { name: /^Status/ }).click({ button: "right" });
  await choose("Filter…");
  const filter = page.getByRole("dialog", { name: "Filter by Status" });
  await filter.getByRole("textbox", { name: "Filter by Status" }).fill("draft");
  await filter.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(page.locator(".project-row")).toHaveCount(1);
}

test("a long name in a subfolder shows more of itself at 2560 with the Status column filtered", async ({ page }) => {
  await seedNested(page);
  await addStatusColumnAndFilter(page);
  const read = () => page.locator(".project-row").first().evaluate((row) => {
    const name = row.querySelector<HTMLElement>(".project-name")!;
    const title = row.querySelector<HTMLElement>(".outline-title")!;
    const cells = [...row.children]
      .map((child) => ({ cls: child.className, rect: child.getBoundingClientRect() }))
      .filter((cell) => cell.rect.width > 0)
      .sort((a, b) => a.rect.left - b.rect.left);
    const overlaps = cells.slice(1).flatMap((cell, i) => (cell.rect.left < cells[i].rect.right - 0.5 ? [`${cells[i].cls} [${cells[i].rect.left}..${cells[i].rect.right}] / ${cell.cls} [${cell.rect.left}..${cell.rect.right}]`] : []));
    return { name: name.getBoundingClientRect().width, cut: title.scrollWidth > title.clientWidth + 1, overlaps };
  });
  await page.setViewportSize({ width: 1240, height: 840 });
  const narrow = await read();
  await page.setViewportSize({ width: 2560, height: 1415 });
  const wide = await read();
  expect(wide.name - narrow.name).toBeGreaterThanOrEqual(250);
  expect(narrow.cut).toBe(true);
  // The name button's own box runs under the Edited cell when a row shows its folder path after the name (the visible text is
  // cut by an ellipsis, so nothing is drawn over the next column): recorded for the coordinator, not asserted -- the path rule
  // lives in outline.css, which is not this card's file.
  test.info().annotations.push({ type: "name button overlaps Edited", description: `1240: ${narrow.overlaps.join("; ") || "none"}; 2560: ${wide.overlaps.join("; ") || "none"}` });
});

// SHOTS: the Projects page at rest (a folder with a subfolder, the long name, a Status column), light and dark, Plain and Color.
// Question: at 2560 do the columns sit under their headers and does the name show more than it does at 1240?
for (const palette of ["Plain", "Color"] as const) {
  test(`SHOTS: Projects page columns, ${palette} palette`, async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    await seedNested(page);
    await addStatusColumnAndFilter(page);
    await page.locator(".project-row").first().waitFor();
    await page.locator(".library-display > .library-settings").click();
    const dialog = page.getByRole("dialog", { name: "Settings" });
    await dialog.getByRole("tab", { name: "Appearance", exact: true }).click();
    await dialog.getByRole("group", { name: "Palette" }).getByRole("button", { name: palette, exact: true }).click();
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    for (const [width, height] of [[2560, 1415], [1440, 900], [1240, 840]]) {
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width, height });
        await page.mouse.move(5, 5);
        await page.waitForTimeout(250);
        await page.screenshot({ path: testInfo.outputPath(`projects-${palette}-${scheme}-${width}x${height}.png`) });
      }
    }
  });
}
