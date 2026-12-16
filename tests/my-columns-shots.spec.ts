import { expect, test, type Page } from "@playwright/test";

// MY14 screenshots (light and dark): a custom column, the column menu, the property editor and an
// active filter. Only runs with MY_SHOTS=1; writes under node_modules/.cache/personal-word-beta/t361-shots.
const OUT = "node_modules/.cache/personal-word-beta/t361-shots";
const seeds = [
  { id: "dddd0001-0000-4000-8000-000000000001", title: "Root draft", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-03-01T00:00:00.000Z" },
  { id: "dddd0002-0000-4000-8000-000000000002", title: "Essay", createdAt: "2026-01-02T00:00:00.000Z", updatedAt: "2026-03-02T00:00:00.000Z" },
  { id: "dddd0003-0000-4000-8000-000000000003", title: "Deep draft", createdAt: "2026-01-03T00:00:00.000Z", updatedAt: "2026-03-03T00:00:00.000Z" },
];

async function pick(page: Page, label: string) {
  const menu = page.getByRole("menu", { name: "Columns" });
  const rows = await menu.locator('[role="menuitem"], [role="menuitemcheckbox"]').allTextContents();
  const index = rows.findIndex((text) => text.trim() === label);
  if (index < 0) throw new Error(`Column menu item not found: ${label}`);
  await menu.press("Home");
  for (let i = 0; i < index; i++) await menu.press("ArrowDown");
  await menu.press("Enter");
}

for (const scheme of ["light", "dark"] as const) {
  test(`MY14 screenshots (${scheme})`, async ({ page }) => {
    test.skip(!process.env.MY_SHOTS, "screenshots only");
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1280, height: 700 });
    await page.goto("/");
    await page.evaluate((projects) => {
      for (const p of projects) localStorage.setItem(`folio.preview.project.${p.id}`, JSON.stringify({ ...p, revision: 1, order: [], entries: [] }));
      localStorage.setItem("folio.preview.library", JSON.stringify({
        version: 1,
        folders: [{ id: "essays", name: "Essays", parent: null }, { id: "empty", name: "Empty", parent: null }],
        placement: { "dddd0002-0000-4000-8000-000000000002": "essays" },
        order: {},
      }));
    }, seeds);
    await page.reload();
    await expect(page.locator(".project-row")).toHaveCount(3);
    const name = page.locator(".outline-heading.col-name");
    await name.getByRole("button", { name: "Name", exact: true }).click({ button: "right" });
    await pick(page, "Add column…");
    const editor = page.getByRole("dialog", { name: "Add column" });
    await editor.getByRole("textbox", { name: "Column name" }).fill("Status");
    await editor.getByLabel("Column type").selectOption("choice");
    await editor.getByLabel("Column choices").fill("Draft\nDone");
    await page.screenshot({ path: `${OUT}/property-editor-${scheme}.png` });
    await editor.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByRole("combobox", { name: "Status for Root draft" }).selectOption("Draft");
    await page.getByRole("combobox", { name: "Status for Essay" }).selectOption("Done");
    await page.getByRole("combobox", { name: "Status for Deep draft" }).selectOption("Draft");
    await page.screenshot({ path: `${OUT}/custom-column-${scheme}.png` });
    const status = page.locator(".outline-heading[data-prop]");
    await status.getByRole("button", { name: /^Status/ }).click({ button: "right" });
    await expect(page.getByRole("menu", { name: "Columns" })).toBeVisible();
    // The menu fades in; shoot it only once the animation has finished.
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${OUT}/column-menu-${scheme}.png` });
    await pick(page, "Filter…");
    const filter = page.getByRole("dialog", { name: "Filter by Status" });
    await filter.getByRole("textbox", { name: "Filter by Status" }).fill("done");
    await filter.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(page.locator(".project-row")).toHaveCount(1);
    await page.screenshot({ path: `${OUT}/filter-active-${scheme}.png` });
  });
}
