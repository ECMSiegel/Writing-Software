import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { openSettings } from "./helpers/settings";

// ST-3: Settings rows are held to one width, so every row's mark and Reset end at one right edge; a tick row
// starts its box on the names' edge (J4); a "This project" mark sits beside its own row's control.

type Row = { id: string; right: number; reach: number[] | null; scope: string | null; reset: number[] | null; row: number[]; control: number[] | null; dropdown: boolean };

// Every settings row in the open panel, with the boxes the card compares. Boxes are [left, top, right, bottom].
async function rowsOnScreen(page: Page) {
  return page.evaluate(() => {
    const box = (el: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return [r.left, r.top, r.right, r.bottom];
    };
    const rows = [...document.querySelectorAll('[role="dialog"] .settings-form :is(.settings-field, .settings-row)')].map((row) => {
      const kids = [...row.children];
      const control = kids.find((c) => !c.matches('.settings-label, .row-trail, [role="listitem"]'));
      return {
        id: row.getAttribute("data-setting") ?? row.querySelector(".settings-label, .settings-check")?.textContent ?? "?",
        right: row.querySelector(':scope > .row-trail, :scope > [role="listitem"] > .row-trail')?.getBoundingClientRect().right ?? NaN,
        reach: box(row.querySelector(".settings-reach")),
        scope: row.querySelector(".settings-reach")?.textContent ?? null,
        reset: box(row.querySelector(".settings-reset")),
        row: box(row)!,
        control: box(control ?? null),
        dropdown: !!control?.classList.contains("dropdown"),
      };
    });
    const name = document.querySelector('[role="dialog"] .settings-field > .settings-label');
    const checks = [...document.querySelectorAll('[role="dialog"] .settings-row input[type="checkbox"]')].map((c) => c.getBoundingClientRect().left);
    return { rows, nameLeft: name ? name.getBoundingClientRect().left : NaN, checks };
  }) as Promise<{ rows: Row[]; nameLeft: number; checks: number[] }>;
}

async function open(page: Page, tab: string, size: [number, number]) {
  await page.setViewportSize({ width: size[0], height: size[1] });
  await create(page, "Form edge");
  return openSettings(page, tab);
}

for (const tab of ["Appearance", "Writing", "Goals"]) {
  test(`${tab}: one right edge for every row's mark and Reset, checkboxes on the names' edge, marks beside their control`, async ({ page }) => {
    await open(page, tab, [1440, 900]);
    const { rows, nameLeft, checks } = await rowsOnScreen(page);
    expect(rows.length, "the tab has rows").toBeGreaterThan(0);
    const edges = [...new Set(rows.map((r) => Math.round(r.right)).filter((x) => !Number.isNaN(x)))];
    expect(edges, `${tab}: every .row-trail ends at one x`).toHaveLength(1);
    expect(checks.length > 0, `${tab}: tick rows`).toBe(tab !== "Goals");
    for (const x of checks) expect(Math.abs(x - nameLeft), `${tab}: a checkbox starts where the names start`).toBeLessThanOrEqual(1);
    for (const r of rows) {
      if (!r.reach || !r.control || !r.dropdown) continue; // a number box or a stack control ends well short of the 700 px edge by design
      if (r.row[3] - r.row[1] > 40) continue; // a tall stack control: the mark is checked at narrow sizes
      expect(r.reach[0] - r.control[2], `${r.id}: the mark is within 100 px of its control`).toBeLessThanOrEqual(100);
    }
  });
}

// In two columns each column has its own right edge and its own controls column. A mark that does not fit beside its
// control stands under it.
for (const tab of ["Appearance", "Writing"]) {
  test(`${tab} in two columns: one right edge per column, checkboxes on its left edge, marks in their own row`, async ({ page }) => {
    await open(page, tab, [2560, 1440]);
    const rows = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[role="dialog"] .columns-2 .settings-form :is(.settings-field, .settings-row)')].map((row) => {
      const at = (el: Element | null) => el?.getBoundingClientRect() ?? null;
      const box = at(row)!;
      const [dropdown, check, trail, mark] = [at(row.querySelector(":scope > .dropdown")), at(row.querySelector(':scope > [role="listitem"] input')), at(row.querySelector(':scope > .row-trail, :scope > [role="listitem"] > .row-trail')), at(row.querySelector(".settings-reach"))];
      return {
        id: row.getAttribute("data-setting") ?? row.textContent!.slice(0, 30),
        column: Math.round(row.closest(".columns-2 > *")!.getBoundingClientRect().left),
        right: trail ? Math.round(trail.right) : null,
        dropdown: dropdown ? Math.round(dropdown.left - box.left) : null,
        check: check ? Math.round(check.left - box.left) : null,
        whole: !mark || (mark.left >= box.left - 1 && mark.right <= box.right + 1 && mark.top >= box.top - 1 && mark.bottom <= box.bottom + 1),
      };
    }));
    const columns = [...new Set(rows.map((r) => r.column))];
    expect(columns).toHaveLength(2);
    for (const column of columns) {
      const mine = rows.filter((r) => r.column === column);
      expect(new Set(mine.flatMap((r) => (r.right === null ? [] : [r.right]))).size, "one right edge").toBe(1);
      expect(new Set(mine.flatMap((r) => (r.dropdown === null ? [] : [r.dropdown]))).size, "one controls column").toBeLessThanOrEqual(1);
      expect([...new Set(mine.flatMap((r) => (r.check === null ? [] : [r.check])))].filter((x) => x !== 0), "boxes on the column's edge").toEqual([]);
    }
    expect(rows.filter((r) => !r.whole).map((r) => r.id)).toEqual([]);
  });
}

// Narrow windows and search: a mark and its Reset belong to their own row; beside a dropdown control (within 100 px) or directly under it.
// A number box or a stack control is checked for 'inside its own row' only: the 700 px edge is always further than 100 px from a 72 px box.
const narrow: [string, [number, number]][] = [["862 x 682", [862, 682]], ["1100 x 600", [1100, 600]]];
for (const [name, size] of narrow) {
  for (const tab of ["Appearance", "Writing", "Goals"]) {
    test(`at ${name}, ${tab}: each mark and Reset lie inside their own row, beside its control`, async ({ page }) => {
      await open(page, tab, size);
      await checkOwn(page, `${tab} at ${name}`);
    });
  }
}
test("in the search results for colour, each mark and Reset lie inside their own row, beside its control", async ({ page }) => {
  const dialog = await open(page, "Appearance", [1440, 900]);
  await dialog.getByRole("searchbox", { name: "Search settings" }).fill("colour");
  await expect(dialog.locator(".settings-field").first()).toBeVisible();
  await checkOwn(page, "search colour");
});

async function checkOwn(page: Page, where: string) {
  const { rows } = await rowsOnScreen(page);
  expect(rows.length, `${where}: has rows`).toBeGreaterThan(0);
  for (const r of rows) {
    for (const [what, b] of [["mark", r.reach], ["Reset", r.reset]] as const) {
      if (!b) continue;
      expect(b[0], `${where} ${r.id}: ${what} inside its row (left)`).toBeGreaterThanOrEqual(r.row[0] - 1);
      expect(b[2], `${where} ${r.id}: ${what} inside its row (right)`).toBeLessThanOrEqual(r.row[2] + 1);
      expect(b[1], `${where} ${r.id}: ${what} inside its row (top)`).toBeGreaterThanOrEqual(r.row[1] - 1);
      expect(b[3], `${where} ${r.id}: ${what} inside its row (bottom)`).toBeLessThanOrEqual(r.row[3] + 1);
      if (!r.control || !r.dropdown || what === "Reset") continue; // Reset follows the mark, so the mark is the one held to the control
      const under = b[1] >= r.control[3] - 1;
      // Marks end at one right edge, so "All projects" (search results only, ST-15), a narrower word than "This project", starts up to 4 px further out.
      const limit = r.scope === "All projects" ? 104 : 100;
      const gap = b[0] - r.control[2];
      expect(under || gap <= limit, `${where} ${r.id}: ${what} beside its control (within ${limit} px) or directly under it; the gap is ${gap} px`).toBe(true);
    }
  }
}

test("ST-3 shots: Appearance (3 screens), Writing, Goals at 2560, 1240, 862 and 850 (light and dark)", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await create(page, "ST-3 shots");
  const dialog = await openSettings(page, "Appearance");
  const panel = dialog.locator(".settings-page .tabs-set > .tabs-panel");

  const sizes = [
    { width: 2560, height: 1415 },
    { width: 1240, height: 840 },
    { width: 862, height: 682 },
    { width: 850, height: 600 },
  ] as const;

  for (const size of sizes) {
    await page.setViewportSize(size);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });

      // Appearance: 3 screens (top, middle, bottom)
      await dialog.getByRole("tab", { name: "Appearance", exact: true }).click();
      await panel.evaluate((el) => { el.scrollTop = 0; });
      await page.screenshot({ path: testInfo.outputPath(`st3-${size.width}-appearance-1-${scheme}.png`) });
      await panel.evaluate((el) => { el.scrollTop = Math.round(el.clientHeight * 0.85); });
      await page.screenshot({ path: testInfo.outputPath(`st3-${size.width}-appearance-2-${scheme}.png`) });
      await panel.evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await page.screenshot({ path: testInfo.outputPath(`st3-${size.width}-appearance-3-${scheme}.png`) });

      // Writing
      await dialog.getByRole("tab", { name: "Writing", exact: true }).click();
      await panel.evaluate((el) => { el.scrollTop = 0; });
      await page.screenshot({ path: testInfo.outputPath(`st3-${size.width}-writing-${scheme}.png`) });

      // Goals
      await dialog.getByRole("tab", { name: "Goals", exact: true }).click();
      await panel.evaluate((el) => { el.scrollTop = 0; });
      await page.screenshot({ path: testInfo.outputPath(`st3-${size.width}-goals-${scheme}.png`) });
    }
  }
});
