import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { cssColour } from "./helpers/colour";

// HS3 (home stretch 2026-11-11): every checkbox is a square 14px box, not the stock rounded control.

async function openProjectSettings(page: Page) {
  await page.setViewportSize({ width: 1200, height: 900 });
  await create(page, "HS3 checkbox");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.locator(".project-settings .settings-nav")).toBeVisible();
}

async function checkboxStyles(page: Page, scope: string) {
  return page.locator(`${scope} input[type="checkbox"]`).evaluateAll((els) =>
    els.map((el) => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        appearance: cs.appearance,
        radius: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomLeftRadius, cs.borderBottomRightRadius],
        w: Math.round(r.width),
        h: Math.round(r.height),
        borderWidth: cs.borderTopWidth,
      };
    }),
  );
}

function expectSquare(styles: Awaited<ReturnType<typeof checkboxStyles>>, where: string) {
  expect(styles.length, `${where}: has checkboxes`).toBeGreaterThan(0);
  for (const s of styles) {
    expect(s.appearance, `${where}: appearance`).toBe("none");
    expect(s.radius, `${where}: radius`).toEqual(["0px", "0px", "0px", "0px"]);
    expect([s.w, s.h], `${where}: size`).toEqual([14, 14]);
    expect(s.borderWidth, `${where}: border`).toBe("1px");
  }
}

test("checkboxes in project Settings (Writing tab) are square 14px boxes that fill with the accent", async ({ page }) => {
  await openProjectSettings(page);
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  expectSquare(await checkboxStyles(page, ".project-settings"), "project settings");

  const box = page.locator('.project-settings input[type="checkbox"]').first();
  const accent = await cssColour(page, "var(--accent)");
  if (await box.isChecked()) await box.uncheck();
  const before = await box.evaluate((el) => getComputedStyle(el).backgroundColor);
  await box.check();
  const after = await box.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(before).not.toBe(accent);
  expect(after).toBe(accent);
});
