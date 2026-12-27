import type { JSONContent } from "@tiptap/react";
import { newProject } from "../model";
import { defaultDocumentSettings, type Footnote, type ResearchData } from "../research/types";
import type { ExportProject } from "./document";
import { para } from "./media-fixtures";

/** Synthetic export QA document; contains no user writing. */
export function createExportFixture(): ExportProject {
  const project = newProject("Personal Word export fixture");
  project.research = {
    sources: [
      {
        id: "fixture-book",
        kind: "book",
        title: "A Book of Examples",
        authors: ["Jane Smith"],
        publisher: "Example Press",
        year: "2026",
      },
    ],
    notes: [],
    footnotes: [
      {
        id: "fixture-note",
        text: "A native footnote with Latin extended, Greek Ελληνικά, and Cyrillic Кириллица.",
        sourceId: "fixture-book",
        locator: "42",
      },
    ],
  };
  project.documentSettings = {
    ...defaultDocumentSettings,
    bibliography: true,
  };
  project.entries[0].content = {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 1 },
        content: [{ type: "text", text: "Synthetic export QA" }],
      },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Café — Ελληνικά — Кириллица. " },
          { type: "text", text: "Strikethrough", marks: [{ type: "strike" }] },
          { type: "hardBreak" },
          { type: "text", text: "A line after the hard break." },
          { type: "footnoteReference", attrs: { id: "fixture-note" } },
        ],
      },
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "Outer bullet" }],
              },
              {
                type: "orderedList",
                attrs: { start: 4 },
                content: [
                  {
                    type: "listItem",
                    content: [
                      {
                        type: "paragraph",
                        content: [
                          { type: "text", text: "Nested ordered item" },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "A deliberately long token: " + "unbroken-token-".repeat(30),
          },
        ],
      },
    ],
  };
  return project;
}

// The APA export tests' sample: a block quotation, two books and the notes their documents mark.
export const quote = (...content: JSONContent[]): JSONContent => ({ type: "blockquote", content: [para(...content)] });
export const apaSources: ResearchData["sources"] = [
  { id: "ok", kind: "book", title: "Nurseries", authors: ["Ada Okafor"], publisher: "Example Press", year: "2019" },
  { id: "lee", kind: "book", title: "Lanterns", authors: ["Bo Lee"], publisher: "Example Press", year: "2020" },
];
export const cite = (id: string, sourceId: string, extra: Partial<Footnote> = {}): Footnote => ({ id, text: "", sourceId, ...extra });
export const apaNotes: Footnote[] = [
  cite("c-said", "ok", { locator: "42" }),
  { id: "n-free", text: "A free remark." },
  cite("n-src", "lee", { text: "Also see this.", locator: "7" }),
  cite("c-nar", "ok", { narrative: true }),
  cite("c-a", "ok"),
  cite("c-b", "lee"),
  cite("c-quote", "ok", { locator: "9" }),
];
