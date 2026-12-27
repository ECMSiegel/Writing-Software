import { expect, test, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";

// The citation card and names of two words: the family name comes through whole, and the Authors box is what is printed.
// The answer is made up; nothing is asked of Crossref.

const ANSWER = { status: "ok", message: {
  type: "journal-article", DOI: "10.1234/example", title: ["Rivers &amp; Roads"], "container-title": ["Journal of Examples"],
  author: [{ given: "Ana", family: "de la Cruz" }], volume: "12", issue: "3", page: "45-67", issued: { "date-parts": [[2024, 5, 2]] },
} };
const stored = (page: Page) => page.evaluate(() =>
  JSON.parse(localStorage.getItem(Object.keys(localStorage).find((key) => key.startsWith("folio.preview.project."))!)!));

test("a looked-up family name of two words is printed whole, and the card's Authors box changes the note", async ({ page }) => {
  await page.route("https://api.crossref.org/works/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(ANSWER) }));
  // The card stands in the margin beside a floating sidebar.
  await page.addInitScript(() => localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ floating: true })));
  await page.setViewportSize({ width: 1800, height: 1000 });
  await seedSections(page, { count: 1 });
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).evaluate((el: any) => { el.editor.view.focus(); el.editor.commands.focus("end"); });
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const card = page.locator(".citation-card");
  await card.getByLabel("DOI, ISBN or web address", { exact: true }).fill("10.1234/example");
  await card.getByRole("button", { name: "Look up", exact: true }).click();
  const previews = card.locator(".citation-card-previews");
  await expect(previews).toContainText("Ana de la Cruz, “Rivers & Roads,”");
  await expect(previews).toContainText("de la Cruz, Ana. “Rivers & Roads.”");
  // Cleared, and Undo in the box: the family name is still of three words.
  const box = card.locator('[id$="-authors"]');
  await box.focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await expect(previews).not.toContainText("Cruz");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(box).toHaveValue("Ana de la Cruz");
  await expect(previews).toContainText("de la Cruz, Ana. “Rivers & Roads.”");
  // A second author with an initial, key by key.
  await box.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(el.value.length, el.value.length));
  await page.keyboard.press("Enter");
  await page.keyboard.type("John Q. Public");
  await expect(previews).toContainText("Ana de la Cruz and John Q. Public, “Rivers & Roads,”");
  await expect.poll(async () => (await stored(page)).research?.sources?.[0]?.creators?.[1]).toEqual({ role: "author", given: "John Q.", family: "Public" });
  await box.fill("Ana de la Vega");
  await expect(previews).toContainText("Ana de la Vega, “Rivers & Roads,”");
  await expect(previews).not.toContainText("Cruz");
  await card.getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(page.locator(".footnote-row").filter({ has: page.locator(".footnote-body[role=button]") })).toContainText("Ana de la Vega, “Rivers & Roads,”");
  await expect.poll(async () => JSON.stringify((await stored(page)).research?.sources ?? [])).toContain("Vega");
  expect(JSON.stringify((await stored(page)).research.sources)).not.toContain("Cruz");
});
