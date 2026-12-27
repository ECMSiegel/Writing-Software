import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { findBox, projectWithPdf, region, storedProject, toolbar } from "./helpers/pdf";

// PV-8: search inside one PDF; the current hit is marked. PDFs are made here with pdf-lib.

const PHRASE = "the red lantern";
const PAGES = Array.from({ length: 12 }, (_, i) => (i === 1 || i === 4 || i === 8 ? [`Page ${i + 1}`, `Here is ${PHRASE} on this page.`] : [`Page ${i + 1}`, "Plain filler text only."]));

const storedHighlights = async (page: Page) => (await storedProject(page))?.research?.highlights ?? [];

const nextButton = (page: Page) => toolbar(page).getByRole("button", { name: "Next", exact: true });
const previousButton = (page: Page) => toolbar(page).getByRole("button", { name: "Previous", exact: true });
const current = (page: Page) => page.locator("[data-hit-current]");

async function openPdf(page: Page, title: string) {
  const open = await projectWithPdf(page, title, "find.pdf", await textPdf(PAGES));
  await open.click();
  await expect(region(page, "find.pdf")).toBeVisible();
  await expect(findBox(page)).toBeVisible();
}

async function findPhrase(page: Page) {
  await findBox(page).fill(PHRASE);
  await findBox(page).press("Enter");
  await expect(toolbar(page).getByText("1 of 3", { exact: true })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
});

test("(a) Enter finds the phrase, marks the current hit, and Next and Previous move between pages", async ({ page }) => {
  await openPdf(page, "Find basics");
  await findPhrase(page);
  await expect(page.locator('.pdf-page[data-page-index="1"] [data-hit-current]')).toBeVisible();
  await expect(current(page)).toHaveCount(1);
  await nextButton(page).click();
  await expect(toolbar(page).getByText("2 of 3", { exact: true })).toBeVisible();
  await expect(page.locator('.pdf-page[data-page-index="4"] [data-hit-current]')).toBeVisible();
  await previousButton(page).click();
  await expect(toolbar(page).getByText("1 of 3", { exact: true })).toBeVisible();
  await expect(page.locator('.pdf-page[data-page-index="1"] [data-hit-current]')).toBeVisible();
});

test("(d) a phrase that is not there says No matches and marks nothing", async ({ page }) => {
  await openPdf(page, "Find none");
  await findBox(page).fill("a blue submarine");
  await findBox(page).press("Enter");
  await expect(toolbar(page).getByText("No matches", { exact: true })).toBeVisible();
  await expect(page.locator("[data-hit-current], [data-hit]")).toHaveCount(0);
});

test("(g) Highlight acts on the current hit", async ({ page }) => {
  await openPdf(page, "Find highlight");
  await findPhrase(page);
  const button = toolbar(page).getByRole("button", { name: "Highlight", exact: true });
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.locator("[data-highlight-id]")).toHaveCount(1);
  await expect.poll(async () => (await storedHighlights(page)).length).toBe(1);
  const [record] = await storedHighlights(page);
  expect(record.text).toBe(PHRASE);
  expect(record.page).toBe(1);
});

test("(g3) words selected across two pages are not swapped for the current hit by Highlight", async ({ page }) => {
  await openPdf(page, "Find and a page turn");
  await findPhrase(page);
  const highlight = toolbar(page).getByRole("button", { name: "Highlight", exact: true });
  await expect(highlight).toBeEnabled();
  const span = (index: number) => page.locator(`.pdf-page[data-page-index="${index}"] .textLayer span`).first();
  await expect(span(1)).toBeAttached();
  await expect(span(2)).toBeAttached();
  await page.evaluate(() => {
    const word = (index: number) => document.querySelector(`.pdf-page[data-page-index="${index}"] .textLayer span`)!.firstChild!;
    const range = document.createRange();
    range.setStart(word(1), 0);
    range.setEnd(word(2), (word(2).textContent ?? "").length);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
  });
  // Two pages cannot be highlighted: the button is off, and the selection stands.
  await expect(toolbar(page).getByRole("button", { name: "Capture quote", exact: true })).toBeEnabled();
  await expect(highlight).toBeDisabled();
  expect((await storedHighlights(page)).length).toBe(0);
  // With nothing selected the hit is what Highlight marks, as before.
  await page.evaluate(() => window.getSelection()!.removeAllRanges());
  await expect(highlight).toBeEnabled();
  await highlight.click();
  await expect.poll(async () => (await storedHighlights(page)).length).toBe(1);
  expect((await storedHighlights(page))[0]).toMatchObject({ page: 1, text: PHRASE });
});

test("(g2) Highlight pressed again on the same current hit stores nothing new", async ({ page }) => {
  await openPdf(page, "Find highlight twice");
  await findPhrase(page);
  const button = toolbar(page).getByRole("button", { name: "Highlight", exact: true });
  await button.click();
  await expect.poll(async () => (await storedHighlights(page)).length).toBe(1);
  await expect(button).toBeEnabled();
  await button.click(); // the same hit again
  // Then the next hit, so the count settles at a known number: one record per hit.
  await nextButton(page).click();
  await expect(toolbar(page).getByText("2 of 3", { exact: true })).toBeVisible();
  await button.click();
  await expect.poll(async () => (await storedHighlights(page)).length).toBeGreaterThanOrEqual(2);
  expect((await storedHighlights(page)).map((r: { page: number }) => r.page)).toEqual([1, 4]);
});
