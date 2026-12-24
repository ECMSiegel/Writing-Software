import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { showTuckedSidebar } from "./helpers/settings";
import { tabKey, backTabKey } from "./helpers/tab";

// AP-15: in an APA project the Research panel speaks APA (In-text / Narrative / Reference previews, "References",
// no Citation rules box, an APA help line, no Note form); in a Chicago project everything is as before.

async function useApa(page: Page) {
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  const row = page.locator('[data-setting="research.citationStyle"]');
  await row.scrollIntoViewIfNeeded();
  await row.getByRole("button", { name: "Citation style" }).click();
  await page.getByRole("option", { name: "APA 7", exact: true }).click();
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
}

async function openPanel(page: Page, title: string, apa: boolean) {
  await create(page, title);
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await editor.pressSequentially("Evidence here.");
  if (apa) await useApa(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const panel = page.locator(".research-panel");
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Enter manually" }).click();
  await panel.getByLabel("Authors", { exact: true }).fill("Ada Okafor");
  await panel.getByLabel("Title", { exact: true }).fill("Coastal Methods");
  await panel.getByLabel("Year", { exact: true }).fill("2019");
  return panel;
}

test("APA: the previews, the list name, the rules box and the help line", async ({ page }) => {
  const panel = await openPanel(page, "APA panel", true);
  const zone = panel.locator(".citation-previews");
  await expect(zone.locator(".research-collapse-toggle")).toHaveText(["In-text", "Narrative", "Reference"]);
  await expect(zone.locator(".citation-preview").nth(0)).toHaveText("(Okafor, 2019)");
  await expect(zone.locator(".citation-preview").nth(1)).toHaveText("Okafor (2019)");
  await expect(zone.locator(".citation-preview").nth(2)).toContainText("Okafor, A. (2019).");
  await expect(panel.locator(".research-bibliography summary")).toHaveText("References");
  await expect(panel.locator(".citation-rules")).toHaveCount(0);
  await expect(panel.locator(".research-help")).toHaveText("Citations follow APA 7 (student paper). Instructor requirements take precedence.");
  await expect(panel.locator(".research-help a")).toHaveCount(0);
  await expect(panel.getByText("Shortened note")).toHaveCount(0);

  // a cited source: no Note form, a Narrative box that writes the record
  await panel.getByRole("button", { name: "Cite here" }).click();
  const used = panel.getByLabel("Citations of this source");
  await expect(used.getByLabel("Page", { exact: true })).toBeVisible();
  await expect(used.getByText("Note form")).toHaveCount(0);
  const narrative = used.getByRole("checkbox", { name: "Narrative (Author (year))" });
  await narrative.check();
  await expect.poll(() => page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(key)!).research.footnotes[0]?.narrative;
  })).toBe(true);
});

test("APA: the manual box reads Manual reference entry, and only for a source of kind Other", async ({ page }) => {
  const panel = await openPanel(page, "APA manual", true);
  await panel.locator(".source-more summary").click();
  await expect(panel.getByLabel("Manual reference entry")).toHaveCount(0);
  await expect(panel.getByLabel("Manual full note")).toHaveCount(0);
  await panel.getByRole("button", { name: "Source type", exact: true }).click();
  await page.getByRole("option", { name: "Other", exact: true }).click();
  await expect(panel.getByLabel("Manual reference entry")).toBeVisible();
  await expect(panel.getByLabel("Manual full note")).toHaveCount(0);
  await expect(panel.getByLabel("Manual short note")).toHaveCount(0);
  await expect(panel.getByLabel("Manual bibliography entry")).toHaveCount(0);
});

test("Chicago: the panel is as before", async ({ page }) => {
  const panel = await openPanel(page, "Chicago panel", false);
  await expect(panel.locator(".citation-previews .research-collapse-toggle")).toHaveText(["Note", "Shortened note", "Bibliography"]);
  await expect(panel.locator(".research-bibliography summary")).toHaveText("Bibliography");
  await expect(panel.locator(".citation-rules .fold-title")).toHaveText("Citation rules");
  await expect(panel.locator(".research-help a")).toHaveText(["citation guide", "Student paper layout"]);
  await panel.locator(".source-more summary").click();
  await expect(panel.getByLabel("Manual full note")).toBeVisible();
  await expect(panel.getByLabel("Manual short note")).toBeVisible();
  await expect(panel.getByLabel("Manual bibliography entry")).toBeVisible();
  await expect(panel.getByLabel("Manual reference entry")).toHaveCount(0);
  await panel.getByRole("button", { name: "Cite here" }).click();
  const used = panel.getByLabel("Footnotes from this source");
  await expect(used.getByText("Note form")).toBeVisible();
  await expect(used.getByText("Narrative")).toHaveCount(0);
});

// SHOTS: the open source in the APA panel at rest, hovered and keyboard-focused, light and dark, with Reduce Motion,
// both palettes, at 1600, 1280 and 900 px. Saved through testInfo.outputPath.
for (const palette of ["Plain", "Color"] as const) {
  test(`SHOTS: the APA panel, ${palette} palette`, async ({ page }, testInfo) => {
    const panel = await openPanel(page, `APA panel shots ${palette}`, true);
    await showTuckedSidebar(page);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Appearance", exact: true }).click();
    await page.getByRole("group", { name: "Palette" }).getByRole("button", { name: palette, exact: true }).click();
    await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
    const aside = page.locator(".research-aside");
    const toggle = panel.locator(".citation-previews .research-collapse-toggle").nth(1);
    await expect(toggle).toBeVisible();
    for (const width of [1600, 1280, 900]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const [tag, scheme, reduced] of [["light", "light", false], ["dark", "dark", false], ["light-reduce", "light", true], ["dark-reduce", "dark", true]] as const) {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: reduced ? "reduce" : "no-preference" });
        await page.mouse.move(0, 0);
        await toggle.scrollIntoViewIfNeeded();
        await page.waitForTimeout(150);
        const shoot = (name: string) => aside.screenshot({ path: testInfo.outputPath(`${name}-${palette}-${tag}-${width}.png`) });
        await shoot("panel-rest");
        await toggle.hover();
        await shoot("panel-hover");
        await page.mouse.move(0, 0);
        await toggle.focus();
        await page.keyboard.press(backTabKey(page));
        await page.keyboard.press(tabKey(page));
        await expect(toggle).toBeFocused();
        await shoot("panel-focus");
      }
    }
  });
}
