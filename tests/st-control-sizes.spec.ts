import { expect, test, type Locator } from "@playwright/test";
import { create } from "./pages-helpers";
import { openSettings } from "./helpers/settings";

// ST-7: On Settings > Appearance, every dropdown fills its column, sharing it with Add font or a swatch,
// including Caret/Selection/Personal colour rows with and without Custom, and every .segmented is 32 px tall like .settings-button.

async function selectDropdownOption(dialog: Locator, label: string, optionName: string) {
  const trigger = dialog.getByRole("button", { name: label, exact: true });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  await dialog.page().getByRole("option", { name: optionName, exact: true }).click();
}

/** A dropdown with Custom chosen and its swatch together fill the column. */
async function expectSwatchBeside(dialog: Locator, label: string) {
  const trigger = dialog.getByRole("button", { name: label, exact: true });
  const swatch = dialog.getByRole("button", { name: `${label} custom colour`, exact: true });
  await expect(swatch).toBeVisible();

  const triggerBox = (await trigger.boundingBox())!;
  const swatchBox = (await swatch.boundingBox())!;
  const rowBox = (await trigger.locator("xpath=ancestor::div[contains(@class,'settings-field')][1]").boundingBox())!;

  const field = (await dialog.getByRole("button", { name: "Interface density", exact: true }).boundingBox())!;
  expect(triggerBox.x, `${label} dropdown starts on the controls edge`).toBeCloseTo(field.x, 0);
  expect(swatchBox.x + swatchBox.width, `${label} swatch ends on the controls edge`).toBeCloseTo(field.x + field.width, 0);
  expect(swatchBox.x, `${label} swatch sits to the right of dropdown`).toBeGreaterThanOrEqual(triggerBox.x + triggerBox.width);
  expect(
    Math.abs(swatchBox.y + swatchBox.height / 2 - (triggerBox.y + triggerBox.height / 2)),
    `${label} swatch shares the row line`,
  ).toBeLessThanOrEqual(2);
  expect(swatchBox.x + swatchBox.width, `${label} swatch stays inside row`).toBeLessThanOrEqual(rowBox.x + rowBox.width + 1);
}

test("ST-7: Appearance dropdowns fill one column (Interface font and Add font together), Custom swatch sits beside, and segmented controls are 32 px tall", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 }); // one column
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
    const right = root.querySelector(".settings-nav")!.getBoundingClientRect().right;
    const left = root.querySelector(".segmented")!.getBoundingClientRect().left;
    const add = root.querySelector(".appearance-fonts__row .settings-text-action")!.getBoundingClientRect();
    return { dropdowns, segmented, fieldWidth: right - left, fontWidth: add.left - left - 12 };
  });

  expect(initial.dropdowns.length).toBeGreaterThanOrEqual(8);
  expect(initial.segmented.length).toBeGreaterThanOrEqual(2);
  // Appearance has no boxed button left (J5): the 32 px one to compare with is on General.
  await dialog.getByRole("tab", { name: "General", exact: true }).click();
  const buttonHeight = Math.round((await dialog.getByRole("button", { name: "Check for updates", exact: true }).boundingBox())!.height);
  await dialog.getByRole("tab", { name: "Appearance", exact: true }).click();
  expect(buttonHeight).toBe(32);

  for (const d of initial.dropdowns) {
    if (d.isInterfaceFont) {
      expect(d.width, `${d.label} leaves room for Add font...`).toBeCloseTo(initial.fontWidth, 0);
    } else {
      expect(Math.abs(d.width - initial.fieldWidth), `${d.label} fills the field`).toBeLessThanOrEqual(1);
    }
  }

  for (const s of initial.segmented) {
    expect(Math.abs(s.height - buttonHeight), `segmented ${s.label} is 32 px tall`).toBeLessThanOrEqual(1);
  }

  // With Custom chosen on Caret colour and Selection colour, the swatch shares the field.
  for (const label of ["Caret colour", "Selection colour"] as const) {
    await selectDropdownOption(dialog, label, "Custom");
    await expectSwatchBeside(dialog, label);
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
      // Interface font shares its line with Add font..., which takes a part of the 300 px.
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
  expect(reset.x + reset.width, "Reset is clear of the dropdown and swatch").toBeLessThanOrEqual(trigger.x);
  expect(Math.abs(swatch.y + swatch.height / 2 - (trigger.y + trigger.height / 2))).toBeLessThanOrEqual(2);
});

for (const size of [
  { width: 850, height: 600 },
] as const) {
  test(`ST-7: colour dropdown and Custom swatch fit on one line at ${size.width} x ${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await create(page, `Control sizes ${size.width}`);
    const dialog = await openSettings(page, "Appearance");
    await selectDropdownOption(dialog, "Selection colour", "Custom");
    await expectSwatchBeside(dialog, "Selection colour");
  });
}
