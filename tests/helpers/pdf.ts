import { expect, type Locator, type Page } from "@playwright/test";
import { create } from "../pages-helpers";
import { enterSource, openResearch } from "./research";
import { showTuckedSidebar } from "./settings";

// Shared set-up for the PDF specs. Their PDFs are made with pdf-lib; none of the owner's PDFs is used.

export const READER_FILES = /\/(pdfWorker[^/]*|pdf\.worker\.min[^/]*|pdf\.min[^/]*)$/; // worker, main-thread worker code, and the library chunk

export const DAMAGED = new Uint8Array(Buffer.from("%PDF-1.7\nthis is not a real pdf, only garbage bytes \u0000\u0001\u0002 xref trailer"));

async function attach(source: Locator, fileName: string, bytes: Uint8Array) {
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({ name: fileName, mimeType: "application/pdf", buffer: Buffer.from(bytes) });
  await source.locator("details.source-more").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await expect(source.getByText(fileName, { exact: true })).toBeVisible();
}

/** In the open Research panel: one source entered by hand with `bytes` attached as `fileName`; returns its row. */
export async function addSourceWithPdf(page: Page, sourceTitle: string, fileName: string, bytes: Uint8Array): Promise<Locator> {
  const source = await enterSource(page, sourceTitle);
  await attach(source, fileName, bytes);
  return source;
}

/** A new project with one source that has the PDF attached; returns that source's "Open beside" button. */
export async function projectWithPdf(page: Page, title: string, fileName: string, bytes: Uint8Array): Promise<Locator> {
  await create(page, title);
  await openResearch(page);
  return (await addSourceWithPdf(page, "A local source", fileName, bytes)).getByRole("button", { name: "Open beside" });
}

/** Opens the Research panel and adds one source by `author` with a PDF attached, beside any already there; returns its row. */
export async function addSource(page: Page, name: string, author: string, fileName: string, bytes: Uint8Array) {
  await showTuckedSidebar(page);
  await openResearch(page);
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).last().fill(name);
  await page.getByLabel("Authors", { exact: true }).last().fill(author);
  await page.getByLabel("Year", { exact: true }).last().fill("2026");
  const source = page.locator(".source-item").filter({ hasText: name });
  await attach(source, fileName, bytes);
  return source;
}

export const region = (page: Page, fileName: string) => page.locator(`[role="region"][aria-label="PDF: ${fileName}"]`);
export const toolbar = (page: Page) => page.getByRole("navigation", { name: "PDF controls" });
export const findBox = (page: Page) => toolbar(page).getByRole("textbox", { name: "Find in this PDF", exact: true });
export const drawnCanvases = (page: Page) =>
  page.locator(".pdf-viewer canvas").evaluateAll((all) => all.filter((c) => (c as HTMLCanvasElement).width > 0).length);

/** The saved preview project (src/storage.ts keeps it under folio.preview.project.<id>), as text. */
export const storedRaw = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."));
    return key ? localStorage.getItem(key) : null;
  });
export const storedProject = async (page: Page) => JSON.parse((await storedRaw(page)) ?? "null");

export type Quotation = { quote?: string; plain?: string; locator?: string; source?: string };

/**
 * Writes a manuscript of cited quotations straight into the stored project (nothing is open in the app while it is
 * written), then opens the project with Research shown.
 */
export async function seedQuotations(page: Page, title: string, items: Quotation[], sourceCount = 1) {
  await expect
    .poll(async () => {
      const sources: { pdf?: unknown }[] = JSON.parse((await storedRaw(page)) ?? "{}").research?.sources ?? [];
      return sources.length === sourceCount && sources.every((s) => s.pdf);
    })
    .toBe(true);
  await page.reload();
  await expect(page.getByText(title).first()).toBeVisible();
  await page.evaluate(
    ({ items }) => {
      const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."))!;
      const project = JSON.parse(localStorage.getItem(key)!);
      const sources = project.research.sources as { id: string; title: string }[];
      const footnotes: unknown[] = [];
      const paragraphs = items.map((item, i) => {
        const id = `fn-${i + 1}`;
        const owner = (item.source ? sources.find((s) => s.title === item.source) : sources[0])!;
        footnotes.push({ id, text: "", sourceId: owner.id, locator: item.locator, form: "auto" });
        const text = item.quote !== undefined ? `He wrote “${item.quote}”` : item.plain!;
        return { type: "paragraph", content: [{ type: "text", text }, { type: "footnoteReference", attrs: { id } }] };
      });
      const section = project.entries.find((e: { kind: string }) => e.kind === "section");
      section.content = { type: "doc", content: paragraphs };
      project.research.footnotes = footnotes;
      localStorage.setItem(key, JSON.stringify(project));
    },
    { items },
  );
  await page.reload();
  await page.getByText(title).first().click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await showTuckedSidebar(page);
  await openResearch(page);
}
