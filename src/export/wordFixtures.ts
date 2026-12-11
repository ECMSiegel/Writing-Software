import { entry, newProject } from "../model";
import { defaultDocumentSettings } from "../research/types";
import type { JSONContent } from "@tiptap/react";
import type { ExportProject } from "./document";
import { PNG_ID, note, para, text } from "./media-fixtures";

// Synthetic Word test files, one per class of gap (plan part WD). Every text here is made up; none is user writing.

const heading = (level: number, t: string): JSONContent => ({
  type: "heading",
  attrs: { level },
  content: [text(t)],
});

function withBody(title: string, content: JSONContent[]): ExportProject {
  const p = newProject(title);
  p.entries[0].content = { type: "doc", content };
  return p;
}

/** A code block with a tab, a blank line and four leading spaces, plus a soft hyphen, a no-break hyphen and a no-break space. */
export function codeFixture(): ExportProject {
  return withBody("Word fixture: code", [
    para(text("Synthetic fixture: a code block and three special characters.")),
    {
      type: "codeBlock",
      content: [text("line one\n\tindented by a tab\n\n    four spaces\nlast line")],
    },
    para(text("soft­hyphen, non‑breaking hyphen, non breaking space")),
  ]);
}

/** Chicago, endnotes, contents, bibliography, "n of total" page numbers, front matter ending at the second section. */
export function bookFixture(): ExportProject {
  const p = newProject("Word fixture: book");
  p.templateId = "chicago";
  p.research = {
    sources: [
      { id: "src-1", kind: "book", title: "A Synthetic Book", authors: ["Jane Smith"], publisher: "Example Press", year: "2026" },
    ],
    notes: [],
    footnotes: [{ id: "n-1", text: "A synthetic endnote.", sourceId: "src-1", locator: "7" }],
  };
  const second = entry("section", "Body");
  p.entries.push(second);
  p.order.push(second.id);
  p.documentSettings = {
    ...defaultDocumentSettings,
    bibliography: true,
    pageNumbers: true,
    pageNumberStyle: "n-of-total",
    notes: "end",
    toc: true,
    frontMatterEnd: second.id,
  };
  p.entries[0].content = {
    type: "doc",
    content: [
      heading(1, "Synthetic front matter"),
      para(text("Synthetic fixture: the first section, before the body starts.")),
      { type: "pageBreak" },
      heading(2, "After the page break"),
      para(text("Text after a page break.")),
    ],
  };
  second.content = {
    type: "doc",
    content: [
      heading(1, "Synthetic body"),
      para(text("Body text with a note."), note("n-1")),
      heading(2, "A second-level heading"),
      para(text("More synthetic body text.")),
    ],
  };
  return p;
}

/** Footnotes (placement foot) with one note of two paragraphs. */
export function notesFixture(): ExportProject {
  const p = withBody("Word fixture: notes", [
    para(text("Synthetic fixture: a paragraph with a two-paragraph note."), note("n-1")),
  ]);
  p.research = {
    sources: [],
    notes: [],
    footnotes: [{ id: "n-1", text: "First paragraph of the note.\n\nSecond paragraph, after a blank line." }],
  };
  p.documentSettings = { ...defaultDocumentSettings, notes: "foot" };
  return p;
}

/** A table with a header row whose first body cell holds a two-item bullet list. */
export function tableFixture(): ExportProject {
  const cell = (type: "tableHeader" | "tableCell", ...content: JSONContent[]): JSONContent => ({ type, content });
  const item = (t: string): JSONContent => ({ type: "listItem", content: [para(text(t))] });
  return withBody("Word fixture: table", [
    para(text("Synthetic fixture: a table with a list in a cell.")),
    {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [cell("tableHeader", para(text("List"))), cell("tableHeader", para(text("Plain")))],
        },
        {
          type: "tableRow",
          content: [
            cell("tableCell", { type: "bulletList", content: [item("First item"), item("Second item")] }),
            cell("tableCell", para(text("A plain cell"))),
          ],
        },
      ],
    },
  ]);
}

/** A link, a captioned picture (export it with imageAssets() from media-fixtures), and a second link. */
export function linksFixture(): ExportProject {
  const link = (t: string, href: string): JSONContent => ({
    type: "text",
    text: t,
    marks: [{ type: "link", attrs: { href } }],
  });
  return withBody("Word fixture: links", [
    para(text("Synthetic fixture: a link to "), link("a web page", "https://example.com/page"), text(".")),
    {
      type: "image",
      attrs: { assetId: PNG_ID, alt: "A red pixel", title: null, width: null, height: null, caption: "A synthetic caption" },
    },
    para(text("Another paragraph with "), link("a second link", "https://example.org/")),
  ]);
}

export const wordFixtures: Record<string, () => ExportProject> = {
  code: codeFixture,
  book: bookFixture,
  notes: notesFixture,
  table: tableFixture,
  links: linksFixture,
};
