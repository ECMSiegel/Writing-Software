import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { openList } from "./helpers/settings";

// ST-9: a checkbox-list row reached by the keyboard wears the written ring (--focus-ring, --focus-offset),
// not the old 1 px line. The rows that can be reached by Tab are the Customise toolbar rows.

test.use({ viewport: { width: 1280, height: 900 } });

async function openWriting(page: Page) {
  await create(page, "List rows");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
}

/** The ring a probe element draws with the written tokens, beside the row, so the same variables resolve. */
async function written(row: Locator) {
  return row.evaluate((el) => {
    const probe = document.createElement("div");
    probe.style.outline = "var(--focus-ring)";
    probe.style.outlineOffset = "var(--focus-offset)";
    el.parentElement!.appendChild(probe);
    const s = getComputedStyle(probe);
    const out = { width: s.outlineWidth, style: s.outlineStyle, color: s.outlineColor, offset: s.outlineOffset };
    probe.remove();
    return out;
  });
}

const drawn = (row: Locator) =>
  row.evaluate((el) => {
    const s = getComputedStyle(el);
    return { width: s.outlineWidth, style: s.outlineStyle, color: s.outlineColor, offset: s.outlineOffset };
  });

for (const scheme of ["light", "dark"] as const) {
  test(`ST-9: a Customise toolbar row reached by Tab wears the written ring (${scheme})`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 2560, height: 1415 });
    await openWriting(page);
    await openList(page, "toolbar.order");
    const rows = page.getByRole("region", { name: "Customise toolbar" }).locator("[data-toolbar-setting-group]");
    const row = rows.nth(1);
    await row.scrollIntoViewIfNeeded();
    // Tab onto the row, so the browser counts the focus as the keyboard's.
    await rows.nth(0).focus();
    for (let i = 0; i < 4 && !(await row.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(row).toBeFocused();
    const ring = await drawn(row);
    expect(ring, "the ring the row draws").toEqual(await written(row));
    expect(ring.width).toBe("2px");
    expect(ring.style).toBe("solid");
    await page.screenshot({ path: testInfo.outputPath(`toolbar-row-ring-2560-${scheme}.png`) });
    // The same ring at the smaller window.
    await page.setViewportSize({ width: 1240, height: 840 });
    await expect(row).toBeFocused();
    expect(await drawn(row)).toEqual(await written(row));
    await page.screenshot({ path: testInfo.outputPath(`toolbar-row-ring-1240-${scheme}.png`) });
  });
}
