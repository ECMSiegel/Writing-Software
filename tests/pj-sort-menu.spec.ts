import { test, expect, type Page } from "@playwright/test";

test.setTimeout(120_000);

const FIRST = "cccc0001-0000-4000-8000-000000000001";
const SECOND = "cccc0002-0000-4000-8000-000000000002";

async function seedTwo(page: Page) {
  await page.goto("/");
  await page.evaluate(
    ({ first, second }) => {
      for (const [id, title, updatedAt] of [
        [first, "Alpha", "2026-11-01T12:00:00.000Z"],
        [second, "Beta", "2026-10-01T12:00:00.000Z"],
      ] as const) {
        const entry = {
          id: `${id.slice(0, 8)}-0000-4000-8000-000000000000`,
          kind: "section",
          title: "S",
          content: { type: "doc", content: [{ type: "paragraph" }] },
          text: "hello world",
          updatedAt,
          origin: null,
        };
        localStorage.setItem(
          "folio.preview.project." + id,
          JSON.stringify({ id, title, createdAt: updatedAt, updatedAt, revision: 1, order: [entry.id], entries: [entry] }),
        );
      }
      localStorage.setItem("folio.preview.library", JSON.stringify({ version: 1, folders: [], placement: {}, order: {} }));
    },
    { first: FIRST, second: SECOND },
  );
  await page.reload();
  await expect(page.locator("[data-project-id]")).toHaveCount(2);
}

async function openSortMenu(page: Page) {
  await page.getByRole("button", { name: "Sort projects" }).click();
  const menu = page.getByRole("menu", { name: "Sort projects" });
  await expect(menu).toBeVisible();
  await page.waitForTimeout(400);
  return menu;
}

test("sort menu shows all four groups without scrolling at 1240x900 and scrolls inside 1100x500", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 900 });
  await seedTwo(page);
  const menu = await openSortMenu(page);
  const dims = await menu.evaluate((m) => ({ scrollHeight: m.scrollHeight, clientHeight: m.clientHeight }));
  expect(dims.scrollHeight).toBeLessThanOrEqual(dims.clientHeight + 1);

  const lastRow = menu.getByRole("group", { name: "Dates" }).getByRole("menuitemradio", { name: "Relative dates", exact: true });
  const box = (await lastRow.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(900);

  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  // Stop-and-ask check: at 862 x 682 the menu must neither cover its own button nor leave the window.
  await page.setViewportSize({ width: 862, height: 682 });
  const triggerBox = (await page.getByRole("button", { name: "Sort projects" }).boundingBox())!;
  const narrowMenu = await openSortMenu(page);
  const narrowDims = await narrowMenu.evaluate((m) => {
    const r = m.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  });
  expect(narrowDims.top).toBeGreaterThanOrEqual(0);
  expect(narrowDims.bottom).toBeLessThanOrEqual(682);
  expect(narrowDims.left).toBeGreaterThanOrEqual(0);
  expect(narrowDims.right).toBeLessThanOrEqual(862);
  const overlapsTrigger =
    narrowDims.left < triggerBox.x + triggerBox.width &&
    narrowDims.right > triggerBox.x &&
    narrowDims.top < triggerBox.y + triggerBox.height &&
    narrowDims.bottom > triggerBox.y;
  expect(overlapsTrigger).toBe(false);

  await page.keyboard.press("Escape");
  await expect(narrowMenu).toHaveCount(0);

  await page.setViewportSize({ width: 1100, height: 500 });
  const shortMenu = await openSortMenu(page);
  const shortDims = await shortMenu.evaluate((m) => {
    const r = m.getBoundingClientRect();
    return { scrollHeight: m.scrollHeight, clientHeight: m.clientHeight, top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  });
  expect(shortDims.scrollHeight).toBeGreaterThan(shortDims.clientHeight);
  expect(shortDims.top).toBeGreaterThanOrEqual(0);
  expect(shortDims.bottom).toBeLessThanOrEqual(500);
  expect(shortDims.left).toBeGreaterThanOrEqual(0);
  expect(shortDims.right).toBeLessThanOrEqual(1100);
});

for (const size of [
  { width: 2560, height: 1415 },
  { width: 1240, height: 900 },
  { width: 1240, height: 840 },
  { width: 862, height: 682 },
  { width: 850, height: 600 },
] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`sort menu open screenshot ${size.width}x${size.height} ${scheme}`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize(size);
      await seedTwo(page);
      await openSortMenu(page);
      await page.screenshot({ path: testInfo.outputPath(`pj5-sort-menu-${size.width}x${size.height}-${scheme}.png`) });
    });
  }
}
