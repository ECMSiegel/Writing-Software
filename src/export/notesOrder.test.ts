import { expect, it } from "vitest";
import JSZip from "jszip";
import { newProject } from "../model";
import { exportDocx } from "./docx";

// Endnotes that restart per section are gathered under "Notes". Word puts that section BEFORE the Bibliography, as the PDF does.
it("Word puts the gathered Notes section before the Bibliography", async () => {
  const p = newProject("Order project");
  p.research = {
    sources: [{ id: "s1", kind: "book", title: "A Book", authors: ["Jane Smith"], year: "2026" }],
    notes: [],
    footnotes: [{ id: "n1", text: "Alpha note.", sourceId: "s1" }],
  };
  p.entries[0].title = "First section";
  p.entries[0].content = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Body." }, { type: "footnoteReference", attrs: { id: "n1" } }] }],
  };
  p.documentSettings = { ...p.documentSettings, notes: "end", noteNumbering: "per-section", bibliography: true, bibliographyScope: "all" };
  const zip = await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer());
  const xml = await zip.file("word/document.xml")!.async("string");
  const text = [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map((m) => [...m[0].matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((t) => t[1]).join(""));
  expect(text).toContain("Bibliography");
  expect(text).toContain("Notes");
  expect(text.indexOf("Notes")).toBeLessThan(text.indexOf("Bibliography"));
});
