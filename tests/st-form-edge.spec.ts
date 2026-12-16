import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { openSettings } from "./helpers/settings";

// ST-3: Settings rows are held to one width, so every row's mark and Reset end at one right edge; a checkbox
// row starts its box in the controls column; a "This project" mark sits beside its own row's control.

type Row = { id: string; right: number; reach: number[] | null; scope: string | null; reset: number[] | null; row: number[]; control: number[] | null; dropdown: boolean };

// Every settings row in the open panel, with the boxes the card compares. Boxes are [left, top, right, bottom].
async function rowsOnScreen(page: Page) {
  return page.evaluate(() => {
    const box = (el: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return [r.left, r.top, r.right, r.bottom];
    };
    const rows = [...document.querySelectorAll('[role="dialog"] .settings-form > :is(.settings-field, .settings-row)')].map((row) => {
      const kids = [...row.children];
      const control = kids.find((c) => !c.classList.contains("settings-label") && !c.classList.contains("row-trail") && !(c.tagName === "LABEL" && c.classList.contains("settings-check")));
      return {
        id: row.getAttribute("data-setting") ?? row.querySelector(".settings-label, .settings-check")?.textContent ?? "?",
        right: row.querySelector(":scope > .row-trail")?.getBoundingClientRect().right ?? NaN,
        reach: box(row.querySelector(".settings-reach")),
        scope: row.querySelector(".settings-reach")?.textContent ?? null,
        reset: box(row.querySelector(".settings-reset")),
        row: box(row)!,
        control: box(control ?? null),
        dropdown: !!control?.classList.contains("dropdown"),
      };
    });
    const dropdown = document.querySelector('[role="dialog"] .settings-field > .dropdown');
    const checks = [...document.querySelectorAll('[role="dialog"] .settings-row input[type="checkbox"]')].map((c) => c.getBoundingClientRect().left);
    return { rows, dropdownLeft: dropdown ? dropdown.getBoundingClientRect().left : NaN, checks };
  }) as Promise<{ rows: Row[]; dropdownLeft: number; checks: number[] }>;
}

async function open(page: Page, tab: string, size: [number, number]) {
  await page.setViewportSize({ width: size[0], height: size[1] });
  await create(page, "Form edge");
  return openSettings(page, tab);
}

for (const tab of ["Appearance", "Writing", "Goals"]) {
  test(`${tab}: one right edge for every row's mark and Reset, checkboxes in the controls column, marks beside their control`, async ({ page }) => {
    await open(page, tab, [1440, 900]);
    const { rows, dropdownLeft, checks } = await rowsOnScreen(page);
    expect(rows.length, "the tab has rows").toBeGreaterThan(0);
    const edges = [...new Set(rows.map((r) => Math.round(r.right)).filter((x) => !Number.isNaN(x)))];
    expect(edges, `${tab}: every .row-trail ends at one x`).toHaveLength(1);
    if (checks.length) {
      expect(Number.isNaN(dropdownLeft), `${tab}: a dropdown row to compare with`).toBe(false);
      for (const x of checks) expect(Math.abs(x - dropdownLeft), `${tab}: a checkbox starts where the dropdowns start`).toBeLessThanOrEqual(1);
    }
    for (const r of rows) {
      if (!r.reach || !r.control || !r.dropdown) continue; // a number box or a stack control ends well short of the 700 px edge by design
      if (r.row[3] - r.row[1] > 40) continue; // a tall stack control: the mark is checked at narrow sizes
      expect(r.reach[0] - r.control[2], `${r.id}: the mark is within 100 px of its control`).toBeLessThanOrEqual(100);
    }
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

test("step 5: @container (max-width: 560px) holds at 800 px and wraps stack controls when the section narrows below 560 px", async ({ page }) => {
  const dialog = await open(page, "Writing", [800, 600]);
  const section = dialog.locator(".project-settings .settings-section").filter({ has: page.locator(".settings-field > .stack") }).first();
  const field = section.locator(".settings-field:has(> .stack)").first();
  const stack = field.locator("> .stack").first();
  await expect(field).toBeVisible();

  const at800 = await field.evaluate((el) => {
    const sec = el.closest(".settings-section")!;
    const st = el.querySelector(":scope > .stack")!;
    return {
      sectionWidth: Math.round(sec.getBoundingClientRect().width),
      flexWrap: getComputedStyle(el).flexWrap,
      stackOrder: getComputedStyle(st).order,
    };
  });
  // At 800 px the Settings popover section is wider than 560 px, so the narrow wrap rule stays off.
  expect(at800.sectionWidth).toBeGreaterThan(560);
  expect(at800.flexWrap).toBe("nowrap");

  // Narrow the viewport so .settings-section is <= 560 px: @container (max-width: 560px) wraps the stack control below its label.
  await page.setViewportSize({ width: 600, height: 600 });
  await expect
    .poll(() =>
      field.evaluate((el) => {
        const sec = el.closest(".settings-section")!;
        const st = el.querySelector(":scope > .stack")!;
        const label = el.querySelector(":scope > .settings-label")!;
        return {
          sectionWidth: Math.round(sec.getBoundingClientRect().width),
          flexWrap: getComputedStyle(el).flexWrap,
          stackOrder: getComputedStyle(st).order,
          stackBelowLabel: st.getBoundingClientRect().top >= label.getBoundingClientRect().bottom - 1,
        };
      }),
    )
    .toMatchObject({
      flexWrap: "wrap",
      stackOrder: "1",
      stackBelowLabel: true,
    });
  await expect(stack).toBeVisible();
});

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
