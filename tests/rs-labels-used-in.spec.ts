import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { chooseCitationStyle, withSource } from "./helpers/research";

// RS-4: a creator's role is capitalised wherever it is shown ("Author 1", "Author 1 given name", "Remove Author 1";
// the stored role stays lower case), and under APA the source's Used in calls an in-text citation a citation.
test.use({ viewport: { width: 1440, height: 900 } });

const panelOf = (page: Page) => page.locator(".research-panel");

const useApa = (page: Page) => chooseCitationStyle(page, "APA 7");

for (const look of ["Plain"] as const) {
  test(`an author row reads "Author 1" with capitalised labels (${look})`, async ({ page }) => {
    await page.goto("/");
    await create(page, `Labels ${look}`);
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
  await expect(panel.locator(".used-in .research-hint").first()).toHaveText("1 citation, 1 footnote, 0 quotes");
  await expect(used.locator(".footnote-item > .field-label")).toHaveText([/^Footnote/, "Citation"]);
  await expect(panel.locator(".source-toggle small").first()).toContainText("1 citation, 1 footnote, 0 quotes");
});

test("Chicago: one cited footnote still reads 1 footnote", async ({ page }) => {
  await page.goto("/");
  const panel = await withSource(page, "Chicago used in", false);
  await panel.getByRole("button", { name: "Cite here" }).click();
  const used = panel.getByLabel("Footnotes from this source", { exact: true });
  await expect(used).toBeVisible();
  await expect(panel.locator(".used-in .research-hint").first()).toHaveText("1 footnote, 0 quotes");
  await expect(used.locator(".footnote-item > .field-label").first()).toHaveText("Footnote");
  await expect(panel.locator(".source-toggle small").first()).toContainText("1 footnote, 0 quotes");
});

test("a note of your own attached to a source stands in a part named for quotes and notes", async ({ page }) => {
  await page.goto("/");
  const panel = await withSource(page, "Own note", false);
  const tab = (name: string) => panel.getByRole("navigation", { name: "Research sections" }).getByRole("button", { name, exact: true });
  await tab("Notes").click();
  await panel.getByRole("button", { name: "Add note", exact: true }).click();
  await panel.locator(".note-item textarea").fill("Ask her about this.");
  await panel.locator(".note-source-field .dropdown-button").click();
  await page.getByRole("option", { name: /Okafor/ }).click();
  await tab("Sources").click();
  if ((await panel.locator(".used-in").count()) === 0) await panel.locator("button.source-toggle.row").first().click();
  await expect(panel.locator(".used-in .research-hint").first()).toHaveText("0 footnotes, 0 quotes");
  const linked = panel.getByRole("region", { name: "Quotes and notes from this source", exact: true });
  await expect(linked.getByRole("textbox", { name: "Note", exact: true })).toHaveValue("Ask her about this.");
});
