import { expect, test } from "@playwright/test";
import { withSource } from "./helpers/research";

// AP-15: in an APA project the Research panel speaks APA (In-text / Narrative / Reference previews, "References",
// no repeat-citation rules, APA's own guides, no Note form); in a Chicago project everything is as before.

test("APA: the previews, the list name, the rules box and the help line", async ({ page }) => {
  const panel = await withSource(page, "APA panel", true);
  const zone = panel.locator(".citation-previews");
  await expect(zone.locator(".research-collapse-toggle")).toHaveText(["In-text", "Narrative", "Reference"]);
  await expect(zone.locator(".citation-preview").nth(0)).toHaveText("(Okafor, 2019)");
  await expect(zone.locator(".citation-preview").nth(1)).toHaveText("Okafor (2019)");
  await expect(zone.locator(".citation-preview").nth(2)).toContainText("Okafor, A. (2019).");
  await expect(panel.locator(".research-body")).not.toContainText("References");
  await expect(panel.locator(".citation-rules")).toHaveCount(0);
  await expect(panel.locator(".research-help")).toHaveText("APA 7 -- citation guide -- Student paper layout");
  for (const link of await panel.locator(".research-help a").all()) await expect(link).toHaveAttribute("href", /^https:\/\/apastyle\.apa\.org\//);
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
  const panel = await withSource(page, "APA manual", true);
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
  const panel = await withSource(page, "Chicago panel", false);
  await expect(panel.locator(".citation-previews .research-collapse-toggle")).toHaveText(["Note", "Shortened note", "Bibliography"]);
  await expect(panel.locator("#sources-heading")).toHaveText("Sources");
  await expect(panel.locator(".citation-rules")).toBeVisible();
  await expect(panel.locator(".research-help a")).toHaveText(["citation guide", "Student paper layout"]);
  for (const link of await panel.locator(".research-help a").all()) await expect(link).toHaveAttribute("href", /chicagomanualofstyle\.org/);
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
