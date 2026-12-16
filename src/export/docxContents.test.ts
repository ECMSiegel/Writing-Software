import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { entry, newProject } from "../model";
import { defaultDocumentSettings } from "../research/types";
import type { ExportProject } from "./document";
import { exportDocx } from "./docx";
import { wordParts } from "./wordParts";

function makeChicagoProject(opts: {
  toc: boolean;
  heading?: boolean;
  endnote?: boolean;
  bibliography?: boolean;
}): ExportProject {
  const project = newProject("Contents Gate Test");
  project.templateId = "chicago";
  const titlePage = entry("section", "Title page");
  titlePage.content = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "A Title" }] }],
  };
  const body = entry("section", "Chapter 1");
  const bodyContent: Record<string, unknown>[] = [];
  if (opts.heading) {
    bodyContent.push({
      type: "heading",
      attrs: { level: 1 },
      content: [{ type: "text", text: "Authored Heading" }],
    });
  }
  const paraContent: Record<string, unknown>[] = [{ type: "text", text: "Body paragraph." }];
  if (opts.endnote || opts.bibliography) {
    paraContent.push({ type: "footnoteReference", attrs: { id: "fn-1" } });
  }
  bodyContent.push({ type: "paragraph", content: paraContent });
  body.content = { type: "doc", content: bodyContent };

  project.entries = [titlePage, body];
  project.order = [titlePage.id, body.id];
  project.research = {
    sources: opts.bibliography
      ? [
          {
            id: "src-1",
            kind: "book",
            title: "Example Book",
            authors: ["Jane Smith"],
            publisher: "Press",
            year: "2024",
          },
        ]
      : [],
    notes: [],
    footnotes:
      opts.endnote || opts.bibliography
        ? [
            {
              id: "fn-1",
              text: opts.bibliography ? "" : "An endnote.",
              ...(opts.bibliography ? { sourceId: "src-1", locator: "12" } : {}),
            },
          ]
        : [],
  };
  const docSettings: Record<string, unknown> = {
    ...defaultDocumentSettings,
    toc: opts.toc,
    notes: opts.endnote ? "end" : "foot",
    bibliography: !!opts.bibliography,
    sectionHeadings: false,
  };
  return {
    ...project,
    documentSettings: docSettings as ExportProject["documentSettings"],
  };
}

async function readDocxDetails(project: ExportProject) {
  const blob = await exportDocx(project);
  const parts = await wordParts(blob);
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const footer1 = (await zip.file("word/footer1.xml")?.async("string")) ?? "";
  const pageBreaks =
    (parts.document.match(/<w:br\b[^>]*w:type="page"/g)?.length ?? 0) +
    (parts.document.match(/<w:pageBreakBefore\b/g)?.length ?? 0);
  const pgNumTypes = parts.document.match(/<w:pgNumType\b[^>]*\/>/g) ?? [];
  return { document: parts.document, footer1, pageBreaks, pgNumTypes };
}

describe("RD-1: Word empty contents gate (Default 18)", () => {
  it("(i) omits contents title, field, and page break when nothing is listed", async () => {
    const on = await readDocxDetails(makeChicagoProject({ toc: true }));
    const off = await readDocxDetails(makeChicagoProject({ toc: false }));

    expect(on.document).toBe(off.document);
    expect(on.document).not.toContain("TOC");
    expect(on.document).not.toContain("TOCHeading");
    expect(on.pageBreaks).toBe(off.pageBreaks);
    expect(on.footer1).toBe(off.footer1);
    expect(on.pgNumTypes).toEqual(off.pgNumTypes);
  });

  it("(ii) writes Contents and one extra page break when an authored heading is present", async () => {
    const on = await readDocxDetails(makeChicagoProject({ toc: true, heading: true }));
    const off = await readDocxDetails(makeChicagoProject({ toc: false, heading: true }));

    expect(on.document).toContain("TOCHeading");
    expect(on.document).toContain("Contents");
    expect(on.document).toContain("TOC");
    expect(on.pageBreaks).toBe(off.pageBreaks + 1);
    expect(on.footer1).toBe(off.footer1);
    expect(on.pgNumTypes).toEqual(off.pgNumTypes);
  });

  it("(iii) writes Contents when endnotes are on and a note exists (Notes heading)", async () => {
    const on = await readDocxDetails(makeChicagoProject({ toc: true, endnote: true }));
    const off = await readDocxDetails(makeChicagoProject({ toc: false, endnote: true }));

    expect(on.document).toContain("TOCHeading");
    expect(on.document).toContain("TOC");
    expect(on.document).toContain("Notes");
    expect(on.pageBreaks).toBe(off.pageBreaks + 1);
    expect(on.footer1).toBe(off.footer1);
    expect(on.pgNumTypes).toEqual(off.pgNumTypes);
  });

  it("(iv) writes Contents when bibliography has a cited source (list title)", async () => {
    const on = await readDocxDetails(makeChicagoProject({ toc: true, bibliography: true }));
    const off = await readDocxDetails(makeChicagoProject({ toc: false, bibliography: true }));

    expect(on.document).toContain("TOCHeading");
    expect(on.document).toContain("TOC");
    expect(on.document).toContain("Bibliography");
    expect(on.pageBreaks).toBe(off.pageBreaks + 1);
    expect(on.footer1).toBe(off.footer1);
    expect(on.pgNumTypes).toEqual(off.pgNumTypes);
  });
});
