import { describe, expect, it, vi } from "vitest";
import { PDFPage } from "pdf-lib";
import { exportPdf } from "./index";
import { bookProject } from "../tocFixture";

// Text drawn on each PDF page, in page order.
async function pagesOf(p: Parameters<typeof exportPdf>[0]): Promise<string[]> {
  const pages: PDFPage[] = [];
  const text = new Map<PDFPage, string>();
  const real = PDFPage.prototype.drawText;
  const spy = vi.spyOn(PDFPage.prototype, "drawText").mockImplementation(function (this: PDFPage, value, options) {
    if (!text.has(this)) { pages.push(this); text.set(this, ""); }
    text.set(this, text.get(this)! + value);
    return real.call(this, value, options);
  });
  try { await exportPdf(p); } finally { spy.mockRestore(); }
  return pages.map((page) => text.get(page)!);
}

describe("PDF contents page", () => {
  it("is absent when the setting is off", async () => {
    const pages = await pagesOf(bookProject(3));
    expect(pages.some((t) => t.includes("Contents") && t.includes("Chapter 3"))).toBe(false);
  }, 30_000);

  for (const template of [undefined, "chicago"]) {
    it(`lists each heading with the page it really lands on (${template ?? "default"} template)`, async () => {
      const p = bookProject(4, template);
      p.documentSettings = { ...p.documentSettings, toc: true };
      const pages = await pagesOf(p);
      const contents = pages.findIndex((t) => t.includes("Contents") && /Chapter 4 \.+\s*\d+/.test(t));
      expect(contents).toBeGreaterThanOrEqual(0);
      for (const name of ["Chapter 2", "Chapter 3", "Chapter 4"]) {
        const listed = Number(new RegExp(`${name} \\.+\\s*(\\d+)`).exec(pages[contents])![1]);
        const landed = pages.findIndex((t, i) => i !== contents && t.includes(name) && !t.includes("Contents"));
        // Page labels: the Chicago title page is unnumbered, so its next page reads 1; otherwise page one reads 1.
        expect(listed, name).toBe(template === "chicago" ? landed : landed + 1);
      }
    }, 30_000);
  }
});
