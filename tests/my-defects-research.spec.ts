import { expect, test } from "@playwright/test";
import { enterSource, openResearch } from "./helpers/research";
import { create } from "./pages-helpers";

// Small written defects in the research panel.

const smallPdf = Buffer.from(
  "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n",
  "ascii",
);

test("a PDF of several megabytes is sized in MB, not KB", async ({ page }) => {
  // 2 MiB file: the defect showed it as "2048.0 KB".
  const bigPdf = Buffer.concat([smallPdf, Buffer.alloc(2 * 1024 * 1024)]);
  await create(page, "PDF size");
  await openResearch(page);
  const source = await enterSource(page, "A large source");
  await source
    .locator('.source-pdf-field input[type="file"]')
    .setInputFiles({ name: "large.pdf", mimeType: "application/pdf", buffer: bigPdf });
  await source.locator("details.source-more").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await expect(source.locator(".source-pdf-size")).toHaveText("2.0 MB");
});
