import { test, expect, type Locator, type Page } from "@playwright/test";

// ST-4: the Shortcuts tab looks like the other tabs. One key column, the filter in the label and controls
// columns, boxed buttons, a quiet per-row Reset, and "None" for an action with no key.

async function openTab(page: Page, tab: string) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: tab, exact: true }).click();
}

async function openAllGroups(section: Locator) {
  const closed = section.locator('button[aria-expanded="false"]');
  while ((await closed.count()) > 0) await closed.first().click();
}

const left = (loc: Locator) => loc.evaluate((el) => el.getBoundingClientRect().left);
const right = (loc: Locator) => loc.evaluate((el) => el.getBoundingClientRect().right);

for (const size of [{ width: 2560, height: 1415 }, { width: 1240, height: 840 }, { width: 862, height: 682 }, { width: 850, height: 600 }]) {
  test(`ST-4: the Shortcuts tab lines up with the other tabs at ${size.width} x ${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("/");

    // The label and controls columns of another tab (General).
    await openTab(page, "General");
    const generalRow = page.locator(".settings-field").first();
    const labelX = await left(generalRow.locator(".settings-label"));
    const controlX = await left(generalRow.locator(".settings-label + *"));

    await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
    const section = page.getByRole("region", { name: "Shortcuts" });
    await expect(section).toBeVisible();
    // The tab's own heading is gone: the tab itself names it.
    await expect(section.getByRole("heading", { name: "Shortcuts", exact: true })).toHaveCount(0);

    const filterRow = section.locator(".settings-field").filter({ has: page.getByLabel("Filter shortcuts") });
    expect(Math.abs((await left(filterRow.locator(".settings-label"))) - labelX)).toBeLessThanOrEqual(1);
    expect(Math.abs((await left(section.getByLabel("Filter shortcuts"))) - controlX)).toBeLessThanOrEqual(1);

    // Save and Load open a file window: the quiet text button. Reset all does its job at once: boxed. All in the
    // controls column.
    for (const [name, look, border] of [["Save key set...", "settings-text-action", "0px"], ["Load key set...", "settings-text-action", "0px"], ["Reset all", "settings-button", "1px"]]) {
      const button = section.getByRole("button", { name, exact: true });
      await expect(button, name).toHaveClass(new RegExp(look));
      expect(await button.evaluate((el) => getComputedStyle(el).borderTopWidth), name).toBe(border);
    }
    expect(Math.abs((await left(section.getByRole("button", { name: "Reset all", exact: true }))) - controlX)).toBeLessThanOrEqual(1);
    expect(Math.abs((await left(section.getByRole("button", { name: "Save key set...", exact: true }))) - controlX)).toBeLessThanOrEqual(1);

    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: test.info().outputPath(`shortcuts-closed-${size.width}-${scheme}.png`) });
    }

    // Open only Edit for the picture, then every group for the measures.
    await section.getByRole("button", { name: "Edit", exact: true }).click();
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: test.info().outputPath(`shortcuts-edit-${size.width}-${scheme}.png`) });
    }
    await page.emulateMedia({ colorScheme: "light" });
    await openAllGroups(section);

    // One key column: every row's key cell ends at one x, Undo and Redo included.
    const chords = section.locator("[data-shortcut] .shortcut-chord");
    const count = await chords.count();
    expect(count).toBeGreaterThan(10);
    const edges = new Set<number>();
    for (let i = 0; i < count; i++) edges.add(Math.round(await right(chords.nth(i))));
    expect([...edges], "right edges of the key cells").toHaveLength(1);
    for (const id of ["edit.undo", "redo"]) {
      const fixed = section.locator(`[data-shortcut="${id}"]`);
      await expect(fixed).toContainText("Not editable");
      expect(Math.round(await right(fixed.locator(".shortcut-chord")))).toBe([...edges][0]);
    }

    // An action with no key says so; no key cell is empty.
    for (let i = 0; i < count; i++) {
      expect((await chords.nth(i).innerText()).trim(), `key cell ${i}`).not.toBe("");
    }

    // A row's Change is boxed; its Reset is the quiet text action.
    const row = section.locator('[data-shortcut="bold"]');
    await expect(row.getByRole("button", { name: "Change", exact: true })).toHaveClass(/settings-button/);
    await expect(row.getByRole("button", { name: "Reset", exact: true })).toHaveClass(/settings-text-action/);
  });
}

// J9: the filter reads words as the other searches do.
test("the filter finds a command by an everyday word, and by the start of a word only", async ({ page }) => {
  await page.goto("/");
  await openTab(page, "Shortcuts");
  const section = page.getByRole("region", { name: "Shortcuts" });
  const filter = section.getByLabel("Filter shortcuts");
  await filter.fill("cross out");
  await expect(section.locator("[data-shortcut]")).toHaveCount(1);
  await expect(section.locator('[data-shortcut="strikethrough"]')).toBeVisible();
  await filter.fill("rikethrough");
  await expect(section.locator("[data-shortcut]")).toHaveCount(0);
});
