import { expect, type Page } from "@playwright/test";

const previewWindow = (page: Page) => page.getByRole("dialog", { name: "PDF preview" });

export async function openPreview(page: Page): Promise<void> {
  await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("menuitem", { name: "Preview PDF", exact: true }).click();
  const preview = previewWindow(page);
  const citationCheck = page.getByRole("dialog", { name: "Check citations before export" });
  await expect(preview.or(citationCheck)).toBeVisible();
  if (await citationCheck.isVisible())
    await citationCheck.getByRole("button", { name: "Export anyway", exact: true }).click();
  await expect(preview).toBeVisible();
  await expect(preview.getByRole("region", { name: "Pages" }).locator("canvas").first()).toBeVisible({ timeout: 90_000 });
}

export async function savedPdfText(page: Page): Promise<string> {
  const preview = previewWindow(page);
  const downloaded = page.waitForEvent("download");
  await preview.getByRole("button", { name: "Save PDF", exact: true }).click();
  const stream = await (await downloaded).createReadStream();
  if (!stream) throw new Error("The saved PDF download has no stream.");
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));

  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = getDocument({ data: new Uint8Array(Buffer.concat(chunks)) });
  const document = await loadingTask.promise;
  try {
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
    }
    return pages.join("\n\n");
  } finally {
    await loadingTask.destroy();
  }
}

export async function thumbCaptions(page: Page): Promise<string[]> {
  return (await previewWindow(page).locator(".preview-number").allTextContents()).map((caption) => caption.trim());
}
