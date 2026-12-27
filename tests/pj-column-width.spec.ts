import { expect, test, type Page } from "@playwright/test";
import { chooseColumnMenuItem } from "./helpers/columns";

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
  await page.locator(".outline-heading.col-name").getByRole("button", { name: "Name", exact: true }).click({ button: "right" });
  await chooseColumnMenuItem(page, "Add column…");
  const editor = page.getByRole("dialog", { name: "Add column" });
  await editor.getByRole("textbox", { name: "Column name" }).fill("Status");
  await page.getByRole("button", { name: "Column type", exact: true }).click();
  await page.getByRole("listbox", { name: "Column type", exact: true }).getByRole("option", { name: "Choice", exact: true }).click();
  await editor.getByLabel("Column choices").fill("Draft\nDone");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: `Status for ${LONG}`, exact: true }).click();
  await page.getByRole("listbox", { name: `Status for ${LONG}`, exact: true }).getByRole("option", { name: "Draft", exact: true }).click();
  await page.locator('.outline-heading[data-prop]').getByRole("button", { name: /^Status/ }).click({ button: "right" });
  await chooseColumnMenuItem(page, "Filter…");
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
    return { name: name.getBoundingClientRect().width, cut: title.scrollWidth > title.clientWidth + 1 };
  });
  await page.setViewportSize({ width: 1240, height: 840 });
  const narrow = await read();
  await page.setViewportSize({ width: 2560, height: 1415 });
  const wide = await read();
  expect(wide.name - narrow.name).toBeGreaterThanOrEqual(250);
  expect(narrow.cut).toBe(true);
});
