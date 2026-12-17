import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { closeSettings, openSettings } from "./helpers/settings";

// TB-6: Page setup's action buttons sit on two lines (Insert page break alone, then Ruler and Side ruler side by side)
// with at least --space-2 (8 px) between buttons and between each button and the panel's edge, and each button's text
// clear of its borders.

async function openPageSetup(
  page: Page,
  mode: "bar" | "more" | "auto",
): Promise<{ setup: Locator; inMore: boolean }> {
  const bar = page.getByRole("toolbar", { name: "Formatting" });
  const direct = bar.getByRole("button", { name: "Page setup", exact: true });
  const more = bar.getByRole("button", { name: "More formatting", exact: true });

  // Wait for toolbar overflow layout to settle after viewport changes.
  await page.waitForTimeout(150);

  if (mode === "bar") {
    await expect(direct).toBeVisible();
    await direct.click();
    const setup = page.getByRole("dialog", { name: "Page setup" });
    await expect(setup).toBeVisible();
    return { setup, inMore: false };
  }

  if (mode === "more" || !(await direct.isVisible())) {
    await expect(more).toBeVisible();
    await more.click();
    const moreDialog = page.getByRole("dialog", { name: "More formatting" });
    await expect(moreDialog).toBeVisible();
    const trigger = moreDialog.getByRole("button", { name: "Page setup", exact: true });
    await expect(trigger).toBeVisible();
    await trigger.click();
    const setup = moreDialog.getByRole("dialog", { name: "Page setup" });
    await expect(setup).toBeVisible();
    return { setup, inMore: true };
  }

  await direct.click();
  const setup = page.getByRole("dialog", { name: "Page setup" });
  await expect(setup).toBeVisible();
  return { setup, inMore: false };
}

async function assertButtonAir(setup: Locator) {
  const pageBreak = setup.getByRole("button", { name: "Insert page break", exact: true });
  const ruler = setup.getByRole("button", { name: "Ruler", exact: true });
  const sideRuler = setup.getByRole("button", { name: "Side ruler", exact: true });

  await expect(pageBreak).toBeVisible();
  await expect(ruler).toBeVisible();
  await expect(sideRuler).toBeVisible();

  // The boxes are read one after another, so the panel must have finished opening first.
  await setup.page().waitForFunction(() => document.getAnimations().length === 0);

  const panel = setup.locator(".toolbar-popover-body.panel");
  const panelBox = (await panel.boundingBox())!;
  const breakBox = (await pageBreak.boundingBox())!;
  const rulerBox = (await ruler.boundingBox())!;
  const sideBox = (await sideRuler.boundingBox())!;

  const space2 = await panel.evaluate((el) =>
    parseFloat(getComputedStyle(el).getPropertyValue("--space-2")),
  );
  expect(space2).toBe(8);

  // Two-line layout (TB-D3): Insert page break on its own line above Ruler and Side ruler.
  const sameRowBreakRuler = Math.abs(breakBox.y - rulerBox.y) < 2;
  if (sameRowBreakRuler) {
    const horizontalGap = rulerBox.x - (breakBox.x + breakBox.width);
    expect(horizontalGap, "gap between Insert page break and Ruler").toBeGreaterThanOrEqual(space2 - 0.5);
  } else {
    const verticalGap = rulerBox.y - (breakBox.y + breakBox.height);
    expect(verticalGap, "vertical gap between Insert page break and Ruler row").toBeGreaterThanOrEqual(space2 - 0.5);
  }
  expect(sameRowBreakRuler, "Insert page break sits on its own row above Ruler").toBe(false);
  expect(Math.abs(rulerBox.y - sideBox.y), "Ruler and Side ruler share one row").toBeLessThan(2);

  // At least --space-2 (8 px) between Ruler and Side ruler.
  const rulerGap = sideBox.x - (rulerBox.x + rulerBox.width);
  expect(rulerGap, "gap between Ruler and Side ruler").toBeGreaterThanOrEqual(space2 - 0.5);

  // At least --space-2 (8 px) between each button and the panel's edges.
  for (const [name, box] of [
    ["Insert page break", breakBox],
    ["Ruler", rulerBox],
    ["Side ruler", sideBox],
  ] as const) {
    expect(box.x - panelBox.x, `${name} left clearance`).toBeGreaterThanOrEqual(space2 - 0.5);
    expect(panelBox.x + panelBox.width - (box.x + box.width), `${name} right clearance`).toBeGreaterThanOrEqual(space2 - 0.5);
    expect(panelBox.y + panelBox.height - (box.y + box.height), `${name} bottom clearance`).toBeGreaterThanOrEqual(space2 - 0.5);
  }

  // Each button's text fits without clipping and stays clear of its borders.
  for (const [name, btn] of [
    ["Insert page break", pageBreak],
    ["Ruler", ruler],
    ["Side ruler", sideRuler],
  ] as const) {
    const metrics = await btn.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      const textRect = range.getBoundingClientRect();
      return {
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        leftGap: textRect.left - rect.left,
        rightGap: rect.right - textRect.right,
      };
    });
    expect(metrics.scrollWidth, `${name} does not overflow`).toBeLessThanOrEqual(metrics.clientWidth + 1);
    expect(metrics.leftGap, `${name} text left clearance`).toBeGreaterThanOrEqual(4);
    expect(metrics.rightGap, `${name} text right clearance`).toBeGreaterThanOrEqual(4);
  }
}

test("TB-6: Page setup buttons sit on two lines with air at 1280 x 800 and keep their actions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await create(page, "Page setup air");
  const { setup } = await openPageSetup(page, "auto");
  await assertButtonAir(setup);

  // Ruler and Side ruler toggle aria-pressed unchanged.
  const ruler = setup.getByRole("button", { name: "Ruler", exact: true });
  const sideRuler = setup.getByRole("button", { name: "Side ruler", exact: true });
  await expect(ruler).toHaveAttribute("aria-pressed", "false");
  await ruler.click();
  await expect(ruler).toHaveAttribute("aria-pressed", "true");
  await ruler.click();
  await expect(ruler).toHaveAttribute("aria-pressed", "false");

  await expect(sideRuler).toHaveAttribute("aria-pressed", "false");
  await sideRuler.click();
  await expect(sideRuler).toHaveAttribute("aria-pressed", "true");
  await sideRuler.click();
  await expect(sideRuler).toHaveAttribute("aria-pressed", "false");

  // Insert page break closes the panel and inserts a manual page break.
  await setup.getByRole("button", { name: "Insert page break", exact: true }).click();
  await expect(setup).toHaveCount(0);
  await expect(page.locator(".manual-page-break")).toHaveCount(1);
});

test("TB-6: Page setup buttons have air on the bar at 2560 x 1415", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await create(page, "Page setup bar");
  const { setup } = await openPageSetup(page, "bar");
  await assertButtonAir(setup);
});

for (const size of [
  { width: 862, height: 682 },
  { width: 850, height: 600 },
] as const) {
  test(`TB-6: Page setup buttons have air inside More at ${size.width} x ${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await create(page, `Page setup More ${size.width}`);
    const { setup } = await openPageSetup(page, "more");
    await assertButtonAir(setup);
  });
}

test("TB-6: Page setup screenshots at 2560, 1240, 862 and 850 (light/dark, Plain/Color)", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await create(page, "Page setup shots");

  const sizes = [
    { width: 2560, height: 1415, mode: "bar" as const },
    { width: 1240, height: 840, mode: "auto" as const },
    { width: 862, height: 682, mode: "more" as const },
    { width: 850, height: 600, mode: "more" as const },
  ];

  for (const palette of ["plain", "color"] as const) {
    if (palette === "color") {
      await page.setViewportSize({ width: 2560, height: 1415 });
      await openSettings(page, "Appearance");
      await page.getByRole("button", { name: "Color", exact: true }).click();
      await expect(page.locator("html")).toHaveAttribute("data-palette", "color");
      await closeSettings(page);
    }

    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const size of sizes) {
        await page.setViewportSize({ width: size.width, height: size.height });
        const { setup, inMore } = await openPageSetup(page, size.mode);
        const ruler = setup.getByRole("button", { name: "Ruler", exact: true });
        await ruler.scrollIntoViewIfNeeded();
        // Wait for Popover's clip-path open transition (<= 220 ms) to finish before taking the picture.
        await page.waitForTimeout(260);
        await page.screenshot({
          path: testInfo.outputPath(
            `tb6-page-setup-${size.width}x${size.height}-${palette}-${scheme}.png`,
          ),
        });
        await page.keyboard.press("Escape");
        if (inMore) await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog", { name: "Page setup" })).toHaveCount(0);
      }
    }
  }
});
