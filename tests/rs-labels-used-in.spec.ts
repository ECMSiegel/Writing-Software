import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { showTuckedSidebar } from "./helpers/settings";

// RS-4: a creator's role is capitalised wherever it is shown ("Author 1", "Author 1 given name", "Remove Author 1";
// the stored role stays lower case), and under APA the source's Used in calls an in-text citation a citation.
test.use({ viewport: { width: 1440, height: 900 } });

const panelOf = (page: Page) => page.locator(".research-panel");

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

async function usePalette(page: Page, palette: "Plain" | "Color") {
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  await page.getByRole("group", { name: "Palette" }).getByRole("button", { name: palette, exact: true }).click();
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
}

/** A project with "Evidence here." and one hand-entered source (Okafor 2019), the Research panel open. */
async function withSource(page: Page, title: string, apa: boolean) {
  await create(page, title);
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await editor.pressSequentially("Evidence here.");
  if (apa) await useApa(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const panel = panelOf(page);
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Enter manually" }).click();
  await panel.getByLabel("Authors", { exact: true }).fill("Ada Okafor");
  await panel.getByLabel("Title", { exact: true }).fill("Coastal Methods");
  await panel.getByLabel("Year", { exact: true }).fill("2019");
  return panel;
}

for (const look of ["Plain", "Color", "Night"] as const) {
  test(`an author row reads "Author 1" with capitalised labels (${look})`, async ({ page }) => {
    if (look === "Night") await page.addInitScript(() => localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "look.id": "night" }) })));
    await page.goto("/");
    await create(page, `Labels ${look}`);
    if (look === "Color") await usePalette(page, "Color");
    await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
    const panel = panelOf(page);
    await expect(panel).toBeVisible();
    // A person author with given and family names, the way a Zotero import brings one.
    await panel.getByRole("button", { name: "Import file", exact: true }).click();
    await page.locator('input[aria-label^="Zotero"]').setInputFiles({
      name: "one.json", mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify([{ id: "s1", type: "book", title: "Coastal Methods", author: [{ family: "Okafor", given: "Ada" }], issued: { "date-parts": [[2019]] } }])),
    });
    await page.getByRole("button", { name: "Add sources" }).click();
    await panel.locator("button.source-toggle.row").first().click();
    await expect(panel.getByText("Author 1", { exact: true })).toBeVisible();
    await expect(panel.getByLabel("Author 1 given name", { exact: true })).toHaveValue("Ada");
    await expect(panel.getByLabel("Author 1 family name", { exact: true })).toHaveValue("Okafor");
    await expect(panel.getByRole("button", { name: "Remove Author 1", exact: true })).toBeVisible();
    await expect(panel.getByText(/author 1/)).toHaveCount(0);
    expect(await panel.evaluate((el) => [...el.querySelectorAll("[aria-label], label")].map((n) => n.getAttribute("aria-label") ?? n.textContent ?? "").filter((t) => /author \d/.test(t)))).toEqual([]);
    // The stored role stays lower case.
    expect(await page.evaluate(() => {
      const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."))!;
      return JSON.parse(localStorage.getItem(key)!).research.sources[0]?.creators?.map((c: { role: string }) => c.role);
    })).toEqual(["author"]);
  });
}

test("APA: one in-text citation reads 1 citation and its row is a Citation", async ({ page }) => {
  await page.goto("/");
  const panel = await withSource(page, "APA used in", true);
  await panel.getByRole("button", { name: "Cite here" }).click();
  const used = panel.getByLabel("Citations of this source", { exact: true });
  await expect(used).toBeVisible();
  await expect(panel.locator(".used-in > .research-hint").first()).toHaveText("1 citation, 0 quotes");
  await expect(used.locator(".footnote-item > .field-label").first()).toHaveText("Citation");
  await expect(panel.locator(".source-toggle small").first()).toContainText("1 citation, 0 quotes");
});

test("APA: a citation and a note with text read 1 citation, 1 footnote", async ({ page }) => {
  await page.goto("/");
  // A Chicago footnote with words of its own, then APA: it stays a note (it has text); a new Cite here is a citation.
  const panel = await withSource(page, "APA both", false);
  await panel.getByRole("button", { name: "Cite here" }).click();
  await panel.getByLabel("Footnotes from this source", { exact: true }).getByLabel("Footnote text").fill("See also the survey.");
  await useApa(page);
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await page.keyboard.press("End");
  await panel.getByRole("button", { name: "Cite here" }).click();
  const used = panel.getByLabel("Citations of this source", { exact: true });
  await expect(panel.locator(".used-in > .research-hint").first()).toHaveText("1 citation, 1 footnote, 0 quotes");
  await expect(used.locator(".footnote-item > .field-label")).toHaveText([/^Footnote/, "Citation"]);
  await expect(panel.locator(".source-toggle small").first()).toContainText("1 citation, 1 footnote, 0 quotes");
});

test("Chicago: one cited footnote still reads 1 footnote", async ({ page }) => {
  await page.goto("/");
  const panel = await withSource(page, "Chicago used in", false);
  await panel.getByRole("button", { name: "Cite here" }).click();
  const used = panel.getByLabel("Footnotes from this source", { exact: true });
  await expect(used).toBeVisible();
  await expect(panel.locator(".used-in > .research-hint").first()).toHaveText("1 footnote, 0 quotes");
  await expect(used.locator(".footnote-item > .field-label").first()).toHaveText("Footnote");
  await expect(panel.locator(".source-toggle small").first()).toContainText("1 footnote, 0 quotes");
});
