import { describe, expect, it, vi } from "vitest";
import { PDFPage } from "pdf-lib";
import { exportPdf } from "./index";
import { bookProject } from "../tocFixture";
import { newProject } from "../../model";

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
    expect(pages.some((t) => t.includes("Contents"))).toBe(false);
  }, 30_000);

  for (const template of [undefined, "chicago"]) {
    it(`lists each heading with the page it really lands on (${template ?? "default"} template)`, async () => {
      const p = bookProject(4, template);
      // No page numbers, so the last listed number is not followed by the page's own.
      p.documentSettings = { ...p.documentSettings, toc: true, pageNumbers: false };
      const pages = await pagesOf(p);
      const contents = pages.findIndex((t) => t.includes("Contents") && /Part 4 \.+\s*\d+/.test(t));
      expect(contents).toBeGreaterThanOrEqual(0);
      for (const name of ["Part 2", "Part 3", "Part 4"]) {
        const listed = Number(new RegExp(`${name} \\.+\\s*(\\d+)`).exec(pages[contents])![1]);
        const landed = pages.findIndex((t, i) => i !== contents && t.includes(name) && !t.includes("Contents"));
        // Page labels: the Chicago title page is unnumbered, so its next page reads 1; otherwise page one reads 1.
        expect(listed, name).toBe(template === "chicago" ? landed : landed + 1);
      }
    }, 30_000);
  }

  // The space above a heading is not where the heading lands: it can stay behind on the page before.
  it("lists the page a heading is drawn on, not the page its space above is on", async () => {
    const p = one([text("Start"), ...Array.from({ length: 52 }, (_, i) => text(`Line ${i}`)), heading("Landing")], "essay");
    p.documentSettings = { ...p.documentSettings, toc: true, lineSpacing: 1, fontSize: 12, bibliography: false, pageNumbers: false };
    const pages = await pagesOf(p);
    const listed = Number(/Landing \.+\s*(\d+)/.exec(pages[0])![1]);
    expect(listed).toBe(pages.findIndex((t, i) => i > 0 && t.includes("Landing")) + 1);
  }, 30_000);

  it("is not printed when the writer typed no heading, though notes are gathered at the end", async () => {
    const p = one([{ type: "paragraph", content: [{ type: "text", text: "Said." }, { type: "footnoteReference", attrs: { id: "n" } }] }]);
    p.research = { sources: [], notes: [], footnotes: [{ id: "n", text: "A note." }] };
    p.documentSettings = { ...p.documentSettings, toc: true, notes: "end" };
    const pages = await pagesOf(p);
    expect(pages.join("\n")).toContain("Notes");
    expect(pages.some((t) => t.includes("Contents"))).toBe(false);
  }, 30_000);

  it("counts a body that opens with a page break from its first page", async () => {
    const p = one([text("Front"), { type: "pageBreak" }, text("Still")]);
    p.entries.push({ ...p.entries[0], id: "body", content: { type: "doc", content: [{ type: "pageBreak" }, text("Body"), { type: "pageBreak" }, text("More")] } });
    p.order.push("body");
    p.documentSettings = { ...p.documentSettings, frontMatterEnd: "body" };
    const pages = await pagesOf(p);
    // Each page is its words, then its number.
    expect(pages).toEqual(["Fronti", "Stillii", "Body1", "More2"]);
  }, 30_000);
});

const text = (value: string) => ({ type: "paragraph", content: [{ type: "text", text: value }] });
const heading = (value: string) => ({ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: value }] });
function one(content: object[], templateId?: string) {
  const p = newProject("One");
  p.templateId = templateId;
  p.entries[0].content = { type: "doc", content };
  return p as Parameters<typeof exportPdf>[0];
}
