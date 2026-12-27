import { expect, test, type Page } from "@playwright/test";
import { create, setPageView } from "./pages-helpers";
import { chooseCitationStyle } from "./helpers/research";

// AP-14: the citation card in an APA project shows "In-text" and "Reference" previews and a Narrative toggle;
// in a Chicago project it is exactly as before (Note, Bibliography, Note form, no Narrative).

// In a narrow window the floating card gives way to the ordinary Research panel, where the style's row is.
async function useApa(page: Page) {
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 1000, height: size.height });
  await chooseCitationStyle(page, "APA 7");
  await page.setViewportSize(size);
}

// The card floats only beside a page in floating mode, in a window wide enough for the margin.
async function openCard(page: Page, title: string, apa: boolean) {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.addInitScript(() => {
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ floating: true }));
  });
  await create(page, title);
  await setPageView(page, true);
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await editor.pressSequentially("Evidence here.");
  if (apa) await useApa(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const card = page.locator(".citation-card");
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Enter manually" }).click();
  await card.getByLabel("Authors", { exact: true }).fill("Ada Okafor");
  await card.getByLabel("Title", { exact: true }).fill("Coastal Methods");
  await card.getByLabel("Year", { exact: true }).fill("2019");
  return card;
}

const storedFootnotes = (page: Page) => page.evaluate(() => {
  const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."))!;
  return JSON.parse(localStorage.getItem(key)!).research.footnotes as { narrative?: boolean }[];
});

test("APA: the card previews In-text and Reference, and Narrative changes the sentence and the record", async ({ page }) => {
  const card = await openCard(page, "APA card", true);
  await expect(card.locator(".preview .field-label")).toHaveText(["In-text", "Reference"]);
  await expect(card.locator(".citation-preview").first()).toHaveText("(Okafor, 2019)");
  await expect(card.locator(".citation-preview").nth(1)).toContainText("Okafor, A. (2019).");
  await expect(card.getByText("Bibliography", { exact: true })).toHaveCount(0);

  await card.getByRole("button", { name: "Cite here" }).click();
  await expect(card.getByLabel("Page", { exact: true })).toBeVisible();
  await expect(card.getByText("Note form")).toHaveCount(0);
  await expect(card.getByText("Ibid.")).toHaveCount(0);
  const narrative = card.getByRole("checkbox", { name: "Narrative (Author (year))" });
  await expect(narrative).not.toBeChecked();
  await expect(card.locator(".preview .field-label")).toHaveText(["In-text", "Reference"]);
  await expect(card.locator(".citation-preview").first()).toHaveText("(Okafor, 2019)");

  await narrative.check();
  await expect(card.locator(".citation-preview").first()).toHaveText("Okafor (2019)");
  await expect.poll(async () => (await storedFootnotes(page))[0]?.narrative).toBe(true);
  await narrative.uncheck();
  await expect(card.locator(".citation-preview").first()).toHaveText("(Okafor, 2019)");
});

test("Chicago: the card is as before", async ({ page }) => {
  const card = await openCard(page, "Chicago card", false);
  await expect(card.locator(".preview .field-label")).toHaveText(["Note", "Bibliography"]);
  await expect(card.getByText("In-text", { exact: true })).toHaveCount(0);
  await card.getByRole("button", { name: "Cite here" }).click();
  await expect(card.getByText("Note form")).toBeVisible();
  await expect(card.getByText("Narrative")).toHaveCount(0);
});

// The card's date box is the one the kind prints from, not a Year box that changes nothing.
test("the card shows Date for a newspaper, an interview and a media source, and what is typed there prints", async ({ page }) => {
  const card = await openCard(page, "Card dates", true);
  const citation = card.locator(".citation-preview").first();
  await expect(citation).toHaveText("(Okafor, 2019)");
  for (const [kind, year] of [["Newspaper article", "2021"], ["Interview", "2022"], ["Media", "2023"]]) {
    await card.getByRole("button", { name: "Source type", exact: true }).click();
    await page.getByRole("option", { name: kind, exact: true }).click();
    await expect(card.getByLabel("Year", { exact: true })).toHaveCount(0);
    await card.getByLabel("Date", { exact: true }).fill(`${year}-03-04`);
    await expect(citation).toContainText(year);
    // Emptied, no year typed or imported before is printed in its stead.
    await card.getByLabel("Date", { exact: true }).fill("");
    await expect(citation).toContainText("n.d.)");
    await card.getByLabel("Date", { exact: true }).fill(year);
  }
});

test("the card shows a thesis's Institution, and what is typed there prints", async ({ page }) => {
  const card = await openCard(page, "Card thesis", true);
  await card.getByRole("button", { name: "Source type", exact: true }).click();
  await page.getByRole("option", { name: "Thesis or dissertation", exact: true }).click();
  await expect(card.getByLabel("Publisher", { exact: true })).toHaveCount(0);
  await card.getByLabel("Institution", { exact: true }).fill("New University");
  await expect(card.locator(".citation-preview").nth(1)).toContainText("New University");
});
