import { expect, test, type Locator } from "@playwright/test";
import { create } from "./pages-helpers";
import { openSettings } from "./helpers/settings";

// ST-7: On Settings > Appearance, every .settings-field dropdown button except Interface font (260 px) is 300 px wide,
// including Caret/Selection/Personal colour rows with and without Custom, and every .segmented is 32 px tall like .settings-button.

async function selectDropdownOption(dialog: Locator, label: string, optionName: string) {
  const trigger = dialog.getByRole("button", { name: label, exact: true });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  await dialog.page().getByRole("option", { name: optionName, exact: true }).click();
}

test("ST-7: Appearance dropdowns are 300 px (Interface font 260 px), Custom swatch sits beside, and segmented controls are 32 px tall", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, "Control sizes");
  const dialog = await openSettings(page, "Appearance");

  const initial = await dialog.evaluate((root) => {
    const dropdowns = [...root.querySelectorAll(".settings-field .dropdown-button")].map((el) => ({
      label: el.getAttribute("aria-label") ?? "",
      width: Math.round(el.getBoundingClientRect().width),
      isInterfaceFont: !!el.closest(".appearance-fonts__menu"),
    }));
    const segmented = [...root.querySelectorAll(".segmented")].map((el) => ({
      label: el.getAttribute("aria-label") ?? "",
      height: Math.round(el.getBoundingClientRect().height),
    }));
    return { dropdowns, segmented };
  });

  expect(initial.dropdowns.length).toBeGreaterThanOrEqual(8);
  expect(initial.segmented.length).toBeGreaterThanOrEqual(2);
  // Appearance has no boxed button left (J5): the 32 px one to compare with is on General.
  await dialog.getByRole("tab", { name: "General", exact: true }).click();
  const buttonHeight = Math.round((await dialog.getByRole("button", { name: "Use this project's settings", exact: true }).boundingBox())!.height);
  await dialog.getByRole("tab", { name: "Appearance", exact: true }).click();
  expect(buttonHeight).toBe(32);

  for (const d of initial.dropdowns) {
    if (d.isInterfaceFont) {
      expect(Math.abs(d.width - 260), `${d.label} stays 260 px`).toBeLessThanOrEqual(1);
    } else {
      expect(Math.abs(d.width - 300), `${d.label} is 300 px`).toBeLessThanOrEqual(1);
    }
  }

  for (const s of initial.segmented) {
    expect(Math.abs(s.height - buttonHeight), `segmented ${s.label} is 32 px tall`).toBeLessThanOrEqual(1);
  }

  // With Custom chosen on Caret colour and Selection colour, each dropdown stays 300 px and its swatch sits beside it inside the row.
  for (const label of ["Caret colour", "Selection colour"] as const) {
    await selectDropdownOption(dialog, label, "Custom");
    const trigger = dialog.getByRole("button", { name: label, exact: true });
    const swatch = dialog.getByRole("button", { name: `${label} custom colour`, exact: true });
    await expect(swatch).toBeVisible();

    const triggerBox = (await trigger.boundingBox())!;
    const swatchBox = (await swatch.boundingBox())!;
    const rowBox = (await trigger.locator("xpath=ancestor::div[contains(@class,'settings-field')][1]").boundingBox())!;

    expect(Math.abs(triggerBox.width - 300), `${label} Custom dropdown is 300 px`).toBeLessThanOrEqual(1);
    expect(swatchBox.x, `${label} swatch sits to the right of dropdown`).toBeGreaterThanOrEqual(triggerBox.x + triggerBox.width);
    expect(
      Math.abs(swatchBox.y + swatchBox.height / 2 - (triggerBox.y + triggerBox.height / 2)),
      `${label} swatch shares the row line`,
    ).toBeLessThanOrEqual(2);
    expect(swatchBox.x + swatchBox.width, `${label} swatch stays inside row`).toBeLessThanOrEqual(rowBox.x + rowBox.width + 1);
  }
});

test("ST-7: in two columns a dropdown is 300 px, or gives way to its row's mark, and the Custom swatch still sits beside its own", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await create(page, "Control sizes wide");
  const dialog = await openSettings(page, "Appearance");
  for (const tab of ["Appearance", "Writing"]) {
    await dialog.getByRole("tab", { name: tab, exact: true }).click();
    const widths = await dialog.locator(".columns-2 .settings-field .dropdown-button").evaluateAll((all) => all.map((el) => ({
      label: el.getAttribute("aria-label") ?? "", width: el.getBoundingClientRect().width, font: !!el.closest(".appearance-fonts__menu"), marked: !!el.closest(".settings-field")!.querySelector(".settings-reach"),
      column: Math.round(el.closest(".columns-2 > *")!.getBoundingClientRect().left),
    })));
    // Writing is shorter since Document setup took its page rows: its dropdowns all stand in one column.
    if (tab === "Appearance") expect(new Set(widths.map((d) => d.column)).size, `${tab}: two columns`).toBe(2);
    for (const d of widths) {
      // Interface font shares its line with Add font..., which takes a little of its 260 px in a column.
      if (d.font) expect(d.width, d.label).toBeLessThanOrEqual(261);
      // A row marked "This project" stays one line, so its dropdown is as wide as the column leaves it.
      else if (d.marked) expect(Math.abs(d.width - 226), `${tab} ${d.label} is 226 px`).toBeLessThanOrEqual(2);
      else expect(Math.abs(d.width - 300), `${tab} ${d.label} is 300 px`).toBeLessThanOrEqual(1);
    }
  }
  await dialog.getByRole("tab", { name: "Appearance", exact: true }).click();
  await selectDropdownOption(dialog, "Selection colour", "Custom");
  const trigger = (await dialog.getByRole("button", { name: "Selection colour", exact: true }).boundingBox())!;
  const swatch = (await dialog.getByRole("button", { name: "Selection colour custom colour", exact: true }).boundingBox())!;
  const reset = (await dialog.locator('[data-setting="selection.colour"] .settings-reset').boundingBox())!;
  expect(swatch.x).toBeGreaterThanOrEqual(trigger.x + trigger.width);
  expect(reset.x, "the swatch is clear of Reset").toBeGreaterThanOrEqual(swatch.x + swatch.width);
  expect(Math.abs(swatch.y + swatch.height / 2 - (trigger.y + trigger.height / 2))).toBeLessThanOrEqual(2);
});

for (const size of [
  { width: 862, height: 682 },
  { width: 850, height: 600 },
] as const) {
  test(`ST-7: 300 px colour dropdown and Custom swatch fit on one line at ${size.width} x ${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await create(page, `Control sizes ${size.width}`);
    const dialog = await openSettings(page, "Appearance");
    await selectDropdownOption(dialog, "Selection colour", "Custom");

    const trigger = dialog.getByRole("button", { name: "Selection colour", exact: true });
    const swatch = dialog.getByRole("button", { name: "Selection colour custom colour", exact: true });
    await expect(swatch).toBeVisible();

    const triggerBox = (await trigger.boundingBox())!;
    const swatchBox = (await swatch.boundingBox())!;
    const rowBox = (await trigger.locator("xpath=ancestor::div[contains(@class,'settings-field')][1]").boundingBox())!;

    expect(Math.abs(triggerBox.width - 300), "Selection colour dropdown is 300 px").toBeLessThanOrEqual(1);
    expect(swatchBox.x, "swatch sits beside dropdown").toBeGreaterThanOrEqual(triggerBox.x + triggerBox.width);
    expect(
      Math.abs(swatchBox.y + swatchBox.height / 2 - (triggerBox.y + triggerBox.height / 2)),
      "swatch shares the row line",
    ).toBeLessThanOrEqual(2);
    expect(swatchBox.x + swatchBox.width, "swatch stays inside row").toBeLessThanOrEqual(rowBox.x + rowBox.width + 1);
  });
}

test("ST-7 shots: Appearance all three screens at 2560, 1240, 862 and 850 (light/dark, Plain/Color)", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await create(page, "ST-7 shots");
  const dialog = await openSettings(page, "Appearance");
  const panel = dialog.locator(".settings-page .tabs-set > .tabs-panel");

  const sizes = [
    { width: 2560, height: 1415 },
    { width: 1240, height: 840 },
    { width: 862, height: 682 },
    { width: 850, height: 600 },
  ] as const;

  for (const palette of ["plain", "color"] as const) {
    if (palette === "color") {
      await panel.evaluate((el) => { el.scrollTop = 0; });
      await dialog.getByRole("button", { name: "Color", exact: true }).click();
      await expect(page.locator("html")).toHaveAttribute("data-palette", "color");
    }

    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const size of sizes) {
        await page.setViewportSize(size);
        await panel.evaluate((el) => { el.scrollTop = 0; });
        await page.screenshot({ path: testInfo.outputPath(`st7-${size.width}-appearance-1-${palette}-${scheme}.png`) });
        await panel.evaluate((el) => { el.scrollTop = Math.round(el.clientHeight * 0.85); });
        await page.screenshot({ path: testInfo.outputPath(`st7-${size.width}-appearance-2-${palette}-${scheme}.png`) });
        await panel.evaluate((el) => { el.scrollTop = el.scrollHeight; });
        await page.screenshot({ path: testInfo.outputPath(`st7-${size.width}-appearance-3-${palette}-${scheme}.png`) });
      }
    }
  }
});
