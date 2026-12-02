import { expect, test, type Page } from "@playwright/test";

// MY44a: small written defects in the research panel (docs/limitations.md line 83).

const smallPdf = Buffer.from(
  "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n",
  "ascii",
);

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

async function openResearch(page: Page) {
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
}

async function addSource(page: Page, title: string) {
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.getByLabel("Year", { exact: true }).fill("2026");
  return page.locator(".source-item").filter({ hasText: title });
}

test("a PDF of several megabytes is sized in MB, not KB", async ({ page }) => {
  // 2 MiB file: the defect showed it as "2048.0 KB".
  const bigPdf = Buffer.concat([smallPdf, Buffer.alloc(2 * 1024 * 1024)]);
  await page.goto("/");
  await create(page, "PDF size");
  await openResearch(page);
  const source = await addSource(page, "A large source");
  await source
    .locator('.source-pdf-field input[type="file"]')
    .setInputFiles({ name: "large.pdf", mimeType: "application/pdf", buffer: bigPdf });
  await source.locator("details.source-more").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await expect(source.locator(".source-pdf-size")).toHaveText("2.0 MB");
});
