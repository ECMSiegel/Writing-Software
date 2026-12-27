import type { JSONContent } from "@tiptap/core";

// The blocks the two walks build on, and the document both of them walk.
export const p = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });
const list = (type: string, ...content: JSONContent[]): JSONContent => ({ type, content });
const li = (...content: JSONContent[]): JSONContent => ({ type: "listItem", content });
const quote = (...content: JSONContent[]): JSONContent => ({ type: "blockquote", content });
export const td = (words: string, attrs = {}, type = "tableCell"): JSONContent => ({ type, attrs, content: [p(words)] });
export const tr = (...content: JSONContent[]): JSONContent => ({ type: "tableRow", content });
const picture = { type: "image", attrs: { assetId: "a".repeat(64), alt: "Picture" } };
export const walkDoc: JSONContent = { type: "doc", content: [
  { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Head" }] },
  list("bulletList",
    li(p("Outer"), list("orderedList", li(p("In"), list("bulletList", li(p("Deep")))), li(p("Two")))),
    li(p("Next"), list("bulletList", li(p("Sub"))), quote(p("Qu")), p("More"))),
  quote(quote({ type: "paragraph", content: [{ type: "text", text: "No", marks: [{ type: "bold" }] },
    { type: "footnoteReference", attrs: { id: "n1" } }, { type: "text", text: "te" }] }), p("Out")),
  picture,
  { type: "table", content: [
    tr(td("h1", {}, "tableHeader"), td("h2", { colwidth: [120] }, "tableHeader"), td("h3", {}, "tableHeader")),
    tr(td("tall", { rowspan: 2 }), td("wide", { colspan: 2, colwidth: [120, 90] })),
    tr(td("c", { colwidth: [120] }), { type: "tableCell", content: [list("bulletList", li(p("Cl"), list("bulletList", li(p("In cell")))))] }),
  ] },
  picture,
  { type: "horizontalRule" },
  p("Tail"),
] };
