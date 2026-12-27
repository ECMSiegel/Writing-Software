import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { cssColour } from "./helpers/colour";

// SB-5: A 1 px --line rule above the first bottom row (Comments by default),
// inset by --edge like row 1; Settings (row 2) keeps its edge-to-edge rule;
// in floating mode all three rules are transparent and the floating sidebar stays unboxed.

async function seedSidebar(page: Page, floating: boolean) {
  await page.addInitScript(
    ({ fl }) => {
      localStorage.setItem(
        "folio.workspace.sidebar",
        JSON.stringify({ width: 280, pinned: true, hover: false, floating: fl }),
      );
    },
    { fl: floating },
  );
}

test("SB-5: docked at 1240 x 840, row 0 has a 1 px --line top border inset like row 1 and row 2 keeps its edge-to-edge rule", async ({
  page,
}) => {
  await seedSidebar(page, false);
  await page.setViewportSize({ width: 1240, height: 840 });
  await create(page, "SB5 docked");

  const lineColor = await cssColour(page, "var(--line)");
  const rows = await page.locator(".sidebar-bottom-groups > .sidebar-group").evaluateAll((els) =>
    els.map((el) => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        borderTopWidth: cs.borderTopWidth,
        borderTopColor: cs.borderTopColor,
        left: Number(r.left.toFixed(1)),
        right: Number(r.right.toFixed(1)),
      };
    }),
  );
  expect(rows).toHaveLength(3);

  // Row 0 has a 1 px top border in --line.
  expect(rows[0].borderTopWidth, "row 0 border-top-width").toBe("1px");
  expect(rows[0].borderTopColor, "row 0 border-top-color").toBe(lineColor);

  // Rows 0 and 1 share the same inset left and right edges (16 px --edge inside 280 px sidebar).
  expect(Math.abs(rows[1].left - rows[0].left)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(rows[1].right - rows[0].right)).toBeLessThanOrEqual(0.5);
  expect(rows[1].borderTopWidth).toBe("1px");
  expect(rows[1].borderTopColor).toBe(lineColor);
  expect(rows[0].left).toBeGreaterThan(rows[2].left);
  expect(rows[0].right).toBeLessThan(rows[2].right);

  // Row 2 (Settings) keeps its untouched edge-to-edge border and bounds (left=0, right=279 inside 280px sidebar with 1px right border).
  expect(rows[2].borderTopWidth).toBe("1px");
  expect(rows[2].borderTopColor).toBe(lineColor);
  expect(rows[2].left).toBe(0);
  expect(rows[2].right).toBe(279);
});

test("SB-5: floating at 1600 x 900, all three bottom rules are 1 px transparent", async ({
  page,
}) => {
  await seedSidebar(page, true);
  await page.setViewportSize({ width: 1600, height: 900 });
  await create(page, "SB5 floating");

  await expect(page.locator(".sidebar-shell.is-floating")).toBeVisible();
  const rows = await page.locator(".sidebar-bottom-groups > .sidebar-group").evaluateAll((els) =>
    els.map((el) => {
      const cs = getComputedStyle(el);
      return {
        borderTopWidth: cs.borderTopWidth,
        borderTopColor: cs.borderTopColor,
      };
    }),
  );
  expect(rows).toHaveLength(3);
  for (const [idx, row] of rows.entries()) {
    expect(row.borderTopWidth, `floating row ${idx} border-top-width`).toBe("1px");
    expect(row.borderTopColor, `floating row ${idx} border-top-color`).toBe("rgba(0, 0, 0, 0)");
  }
});
