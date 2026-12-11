import { expect, test, type Locator, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";

// PV-8: search inside one PDF; the current hit is marked. PDFs are made here with pdf-lib.

const PHRASE = "the red lantern";
const READER_FILES = /\/(pdfWorker[^/]*|pdf\.worker\.min[^/]*|pdf\.min[^/]*)$/;
const PAGES = Array.from({ length: 12 }, (_, i) => (i === 1 || i === 4 || i === 8 ? [`Page ${i + 1}`, `Here is ${PHRASE} on this page.`] : [`Page ${i + 1}`, "Plain filler text only."]));

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

/** A project with one source that has the PDF attached; leaves the source's "Open beside" button ready to press. */
async function projectWithPdf(page: Page, title: string, fileName: string, bytes: Uint8Array): Promise<Locator> {
  await page.goto("/");
  await create(page, title);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A local source");
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.getByLabel("Year", { exact: true }).fill("2026");
  const source = page.locator(".source-item").filter({ hasText: "A local source" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: fileName,
    mimeType: "application/pdf",
    buffer: Buffer.from(bytes),
  });
  await source.locator("details.source-more").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await expect(source.getByText(fileName, { exact: true })).toBeVisible();
  return source.getByRole("button", { name: "Open beside" });
}

const storedHighlights = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."));
    return key ? (JSON.parse(localStorage.getItem(key)!)?.research?.highlights ?? []) : [];
  });

const region = (page: Page, fileName: string) => page.locator(`[role="region"][aria-label="PDF: ${fileName}"]`);
const toolbar = (page: Page) => page.getByRole("navigation", { name: "PDF controls" });
const findBox = (page: Page) => toolbar(page).getByRole("textbox", { name: "Find in this PDF", exact: true });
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

test("(b) Escape clears the marks and returns focus to the scroll region", async ({ page }) => {
  await openPdf(page, "Find escape");
  await findPhrase(page);
  await expect(current(page)).toHaveCount(1);
  await findBox(page).press("Escape");
  await expect(page.locator("[data-hit-current], [data-hit]")).toHaveCount(0);
  await expect(region(page, "find.pdf")).toBeFocused();
  await expect(findBox(page)).toHaveValue("");
});

test("(c) while the text is being read the box says so, and later says the count", async ({ page }) => {
  await openPdf(page, "Find reading");
  await page.evaluate(() => {
    const seen = { reading: false };
    (window as unknown as { __seen: typeof seen }).__seen = seen;
    new MutationObserver(() => {
      if (/Reading text \d+ of 12/.test(document.querySelector(".pdf-find-status")?.textContent ?? "")) seen.reading = true;
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await findPhrase(page);
  expect(await page.evaluate(() => (window as unknown as { __seen: { reading: boolean } }).__seen.reading)).toBe(true);
  await expect(findBox(page)).toHaveAccessibleDescription("1 of 3");
});

test("(d) a phrase that is not there says No matches and marks nothing", async ({ page }) => {
  await openPdf(page, "Find none");
  await findBox(page).fill("a blue submarine");
  await findBox(page).press("Enter");
  await expect(toolbar(page).getByText("No matches", { exact: true })).toBeVisible();
  await expect(page.locator("[data-hit-current], [data-hit]")).toHaveCount(0);
});

test("(e) with the PDF reader unavailable there is no find bar", async ({ page }) => {
  await page.route(READER_FILES, (route) => route.abort());
  const open = await projectWithPdf(page, "Find no reader", "find.pdf", await textPdf(PAGES));
  await open.click();
  await expect(page.locator("iframe.pdf-pane-frame")).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("textbox", { name: "Find in this PDF" })).toHaveCount(0);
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

// (f) A jump mark (a range handed over by requestPdfJump) is drawn like the current hit; this spec cannot trigger
// requestPdfJump from the page, so PV-12's spec case (d) proves it.

for (const palette of ["plain", "color"] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`SHOTS ${palette} ${scheme}`, async ({ page }, testInfo) => {
      test.setTimeout(150_000);
      await page.addInitScript((p) => {
        if (p === "color")
          localStorage.setItem(
            "folio.workspace.appearance",
            JSON.stringify({ theme: "system", palette: "color", sections: { manuscript: "blue", fragments: "green", research: "orange" } }),
          );
      }, palette);
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "no-preference" });
      await openPdf(page, `Find shots ${palette} ${scheme}`);
      await findPhrase(page);
      for (const width of [900, 1280, 1600]) {
        await page.setViewportSize({ width, height: 800 });
        await expect(current(page)).toHaveCount(1);
        const name = `${palette}-${scheme}-${width}`;
        await page.screenshot({ path: testInfo.outputPath(`${name}-rest.png`) });
        await findBox(page).focus();
        await page.screenshot({ path: testInfo.outputPath(`${name}-focus-find.png`) });
        await nextButton(page).hover();
        await page.screenshot({ path: testInfo.outputPath(`${name}-hover-next.png`) });
        await page.mouse.move(0, 0);
      }
      // Close-ups of the same words, first as the current hit, then (after Next) as another hit.
      await page.setViewportSize({ width: 1280, height: 800 });
      const secondPage = page.locator('[data-page-index="1"]');
      const closeUp = async (file: string) => {
        await secondPage.scrollIntoViewIfNeeded();
        const rect = secondPage.locator(".pdf-hit-rect").first();
        await expect(rect).toBeVisible();
        await page.waitForTimeout(300); // the page's canvas is drawn
        const box = (await rect.boundingBox())!;
        await page.screenshot({ path: testInfo.outputPath(file), clip: { x: box.x - 30, y: box.y - 20, width: box.width + 60, height: box.height + 40 } });
      };
      await expect(secondPage.locator("[data-hit-current]")).toHaveCount(1);
      await closeUp(`${palette}-${scheme}-hit-current.png`);
      await nextButton(page).click();
      await expect(toolbar(page).getByText("2 of 3", { exact: true })).toBeVisible();
      await page.mouse.move(0, 0);
      await expect(secondPage.locator("[data-hit-current]")).toHaveCount(0);
      await closeUp(`${palette}-${scheme}-hit-other.png`);
    });
  }
}
