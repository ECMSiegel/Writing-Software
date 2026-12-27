import { expect, test, type Page } from "@playwright/test";
import { colourOf, create } from "./pages-helpers";

async function setupProjectWithAllSections(page: Page, title: string) {
  await create(page, title);

  // Add a fragment so Fragments has a row.
  await page.keyboard.press("Meta+Shift+p");
  await page.keyboard.type("new fragment");
  await page.keyboard.press("Enter");
  await page.getByLabel("Title", { exact: true }).fill("Loose idea");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator('.sidebar-group[data-group="fragments"] .entry-main')).toHaveCount(1);

  // Open Research and import a source so Research has a row and an open source in the panel.
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  const input = page.getByLabel("Zotero CSL JSON file, BibTeX, RIS or EndNote file");
  await input.setInputFiles({
    name: "references.ris",
    mimeType: "application/x-research-info-systems",
    buffer: Buffer.from("TY  - JOUR\nTI  - RIS study\nAU  - Lovelace, Ada\nPY  - 2024\nER  -\n"),
  });
  const dialog = page.getByRole("dialog", { name: "Import research sources" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Add sources", exact: true }).click();
  await expect(page.locator(".source-item")).toHaveCount(1);
  await page.locator(".source-toggle").first().click();
  await expect(page.locator(".source-toggle").first()).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator('.sidebar-group[data-group="research"] .entry-main')).toHaveCount(2); // Bibliography + source
}

for (const scheme of ["light", "dark"] as const) {
  test(`Color palette: heading and row icons take --tint; Research panel does not (${scheme})`, async ({ page }) => {
    await page.setViewportSize({ width: 1240, height: 840 });
    await page.addInitScript(() => {
      localStorage.setItem("folio.workspace.appearance", JSON.stringify({ theme: "system", palette: "color" }));
    });
    await page.emulateMedia({ colorScheme: scheme });
    await setupProjectWithAllSections(page, `Section colours ${scheme}`);

    for (const group of ["manuscript", "fragments", "research"] as const) {
      const groupSel = `.sidebar-group[data-group="${group}"]`;
      const expectedTint = await colourOf(page.locator(groupSel), "--tint");
      const headingSvgColor = await page
        .locator(`${groupSel} > .group-heading .group-title svg`)
        .first()
        .evaluate((el) => getComputedStyle(el).color);
      const rowSvgColor = await page
        .locator(`${groupSel} .entry-main svg`)
        .first()
        .evaluate((el) => getComputedStyle(el).color);

      expect(headingSvgColor).toBe(expectedTint);
      expect(rowSvgColor).toBe(expectedTint);
    }

    const tintResearch = await colourOf(page.locator(":root"), "--tint-research");
    const panelMatches = await page.locator(".research-panel").evaluate((panel, target) => {
      const hits: string[] = [];
      for (const el of [panel, ...Array.from(panel.querySelectorAll("*"))]) {
        const cs = getComputedStyle(el);
        for (const prop of ["color", "backgroundColor", "borderTopColor", "borderRightColor", "borderBottomColor", "borderLeftColor"] as const) {
          if (cs[prop] === target) {
            hits.push(`${el.tagName.toLowerCase()}.${el.className}:${prop}=${cs[prop]}`);
          }
        }
      }
      return hits;
    }, tintResearch);
    expect(panelMatches).toEqual([]);
  });
}
