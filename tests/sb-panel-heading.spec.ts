import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { cssColour } from "./helpers/colour";

// SB-1: The floating citation card lights no sidebar heading; Research stays lit with its panel
// (and when a source is open in a pane), and Fragments stays lit with the Fragment library.

async function seedSidebar(page: Page, floating: boolean, palette: "plain" | "color" = "plain") {
  await page.addInitScript(({ fl, pal }) => {
    localStorage.setItem(
      "folio.workspace.sidebar",
      JSON.stringify({ width: 270, pinned: true, hover: false, floating: fl }),
    );
    if (pal === "color") {
      localStorage.setItem(
        "folio.workspace.appearance",
        JSON.stringify({
          theme: "system",
          palette: "color",
          sections: { manuscript: "blue", fragments: "green", research: "orange" },
        }),
      );
    }
  }, { fl: floating, pal: palette });
}

const textToken = (page: Page) => cssColour(page, "var(--text)");

async function headingStyle(page: Page, group: "research" | "fragments") {
  await page.mouse.move(0, 0);
  const title = page.locator(`.sidebar-group[data-group="${group}"] .group-title`).first();
  await expect(title).toBeVisible();
  return title.evaluate((el) => ({
    weight: Number(getComputedStyle(el).fontWeight),
    color: getComputedStyle(el).color,
    hasDataOpen: !!el.closest("[data-open]"),
  }));
}

test.describe("SB-1: sidebar heading lighting for Research, Fragments, and the citation card", () => {
  test.use({ viewport: { width: 1600, height: 900 } });

  test("Case A: floating off, Research heading is 700 in --text while Research panel is open", async ({ page }) => {
    await seedSidebar(page, false);
    await create(page, "SB1 Case A");
    await page.locator('.sidebar-group[data-group="research"] .group-title').click();
    await expect(page.locator(".research-panel")).toBeVisible();
    const s = await headingStyle(page, "research");
    expect(s.weight).toBe(700);
    expect(s.color).toBe(await textToken(page));
    expect(s.hasDataOpen).toBe(true);
  });

  test("Case C: floating on, citation card opens and lights no heading", async ({ page }) => {
    await seedSidebar(page, true);
    await create(page, "SB1 Case C");
    await expect(page.locator(".sidebar-shell.is-floating")).toHaveCount(1);
    await page.locator('.sidebar-group[data-group="research"] .group-title').click();
    // RS-8 (RS-D15): after Cite here the card is named "Edit citation".
    const card = page.getByRole("dialog", { name: /^(Add a|Edit) citation$/ });
    await expect(card).toBeVisible();
    const s = await headingStyle(page, "research");
    expect(s.weight, "Research heading is not bold while citation card is open").toBeLessThan(600);
    expect(s.hasDataOpen, "Research heading has no data-open ancestor while citation card is open").toBe(false);
  });

  test("Case D: floating on, opening a source in the Research panel lights the Research heading", async ({ page }) => {
    await seedSidebar(page, true);
    await create(page, "SB1 Case D");
    await expect(page.locator(".sidebar-shell.is-floating")).toHaveCount(1);
    await page.locator('.sidebar-group[data-group="research"] .group-title').click();
    const card = page.getByRole("dialog", { name: /^(Add a|Edit) citation$/ });
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: "Enter manually", exact: true }).click();
    await page.keyboard.type("Ada Lovelace");
    await card.getByRole("button", { name: "Cite here", exact: true }).click();
    await card.getByRole("button", { name: "Done", exact: true }).click();
    await expect(card).toHaveCount(0);

    // Clicking the source row in the sidebar opens the full Research panel for that source.
    await page.locator('.sidebar-group[data-group="research"] .entry-main').filter({ hasText: /Lovelace/i }).first().click();
    await expect(page.locator(".research-panel")).toBeVisible();
    const s = await headingStyle(page, "research");
    expect(s.weight).toBe(700);
    expect(s.color).toBe(await textToken(page));
    expect(s.hasDataOpen).toBe(true);
  });
});
