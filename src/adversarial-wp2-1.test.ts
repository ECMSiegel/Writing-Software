import { describe, it, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Editor } from "@tiptap/react";
import type { JSONContent } from "@tiptap/react";
import { documentExtensions } from "./editor/extensions";
import { ReadDocument } from "./components/ReadDocument";

const VALID_ID_1 =
  "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

function createEditor(content?: JSONContent) {
  return new Editor({
    element: null,
    extensions: documentExtensions(),
    content: content ?? {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Init" }] },
      ],
    },
  });
}

function renderReadDoc(
  doc: JSONContent,
  numbers: Record<string, number> = {},
  resolveAsset?: (id: string) => Promise<string | null>,
) {
  return renderToStaticMarkup(
    React.createElement(ReadDocument, {
      content: doc,
      numbers,
      resolveAsset,
    }),
  );
}

describe("Adversarial WP2 (Instance 1): Table Operations in Editor", () => {
  it("handles extreme / boundary rows and cols clamping in insertTable", () => {
    const editor = createEditor();

    // 0 or negative values clamped to min 1
    editor
      .chain()
      .insertTable({ rows: 0, cols: -5, withHeaderRow: false })
      .run();
    let json: any = editor.getJSON();
    let table = json.content?.find((n: any) => n.type === "table");
    expect(table?.content).toHaveLength(1);
    expect(table?.content?.[0].content).toHaveLength(1);
    expect(table?.content?.[0].content?.[0].type).toBe("tableCell");

    // Float values floored and clamped to max (rows: 50, cols: 20)
    editor
      .chain()
      .insertTable({ rows: 100.9, cols: 50.7, withHeaderRow: true })
      .run();
    json = editor.getJSON();
    const tables = json.content?.filter((n: any) => n.type === "table") ?? [];
    const bigTable = tables[tables.length - 1];
    expect(bigTable.content).toHaveLength(50);
    expect(bigTable.content?.[0].content).toHaveLength(20);
    editor.destroy();
  });
});

describe("Adversarial WP2 (Instance 1): Reading View (ReadDocument.tsx)", () => {
  it("renders complex nested block content inside table cells", () => {
    const doc: JSONContent = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    {
                      type: "paragraph",
                      content: [{ type: "text", text: "First paragraph" }],
                    },
                    {
                      type: "heading",
                      attrs: { level: 2 },
                      content: [{ type: "text", text: "Nested Heading" }],
                    },
                    {
                      type: "bulletList",
                      content: [
                        {
                          type: "listItem",
                          content: [
                            {
                              type: "paragraph",
                              content: [{ type: "text", text: "Bullet 1" }],
                            },
                          ],
                        },
                      ],
                    },
                    {
                      type: "blockquote",
                      content: [
                        {
                          type: "paragraph",
                          content: [{ type: "text", text: "Blockquote text" }],
                        },
                      ],
                    },
                    {
                      type: "image",
                      attrs: { assetId: VALID_ID_1, alt: "Nested Image" },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    const html = renderReadDoc(doc);
    expect(html).toContain("<td>");
    expect(html).toContain("<p><span>First paragraph</span></p>");
    expect(html).toContain("<h3><span>Nested Heading</span></h3>");
    expect(html).toContain("<ul><li><p><span>Bullet 1</span></p></li></ul>");
    expect(html).toContain(
      "<blockquote><p><span>Blockquote text</span></p></blockquote>",
    );
    expect(html).toContain('<span class="doc-image-alt">Nested Image</span>');
    expect(html).toContain("</td>");
  });

  it("handles malformed schemas gracefully (empty table, null attrs, missing content)", () => {
    // 1. Empty table node without content
    let html = renderReadDoc({
      type: "doc",
      content: [{ type: "table" }],
    });
    expect(html).toBe("<table><tbody></tbody></table>");

    // 2. Empty tableRow without content
    html = renderReadDoc({
      type: "doc",
      content: [{ type: "table", content: [{ type: "tableRow" }] }],
    });
    expect(html).toBe("<table><tbody><tr></tr></tbody></table>");

    // 3. Cell without content
    html = renderReadDoc({
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [{ type: "tableCell" }],
            },
          ],
        },
      ],
    });
    expect(html).toBe("<table><tbody><tr><td></td></tr></tbody></table>");

    // 4. Cell with invalid / negative / string colspan and rowspan
    html = renderReadDoc({
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  attrs: {
                    colspan: -3,
                    rowspan: "invalid",
                  },
                  content: [
                    {
                      type: "paragraph",
                      content: [{ type: "text", text: "bad attrs" }],
                    },
                  ],
                },
                {
                  type: "tableHeader",
                  attrs: {
                    colspan: NaN,
                    rowspan: null,
                  },
                  content: [
                    {
                      type: "paragraph",
                      content: [{ type: "text", text: "nan attrs" }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    // Should NOT have colspan or rowspan attributes rendered
    expect(html).toContain("<td><p><span>bad attrs</span></p></td>");
    expect(html).toContain("<th><p><span>nan attrs</span></p></th>");
  });

  it("handles image without attrs or missing assetId safely in ReadDocument", () => {
    const html = renderReadDoc({
      type: "doc",
      content: [{ type: "image" }],
    });
    expect(html).toBe(
      '<figure class="doc-image"><span class="doc-image-alt">Image</span></figure>',
    );
  });

  it("sanitizes javascript: links inside table cells and paragraphs in ReadDocument", () => {
    const doc: JSONContent = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        {
                          type: "text",
                          text: "Safe link",
                          marks: [
                            {
                              type: "link",
                              attrs: { href: "https://example.com" },
                            },
                          ],
                        },
                        {
                          type: "text",
                          text: " Malicious link",
                          marks: [
                            {
                              type: "link",
                              attrs: { href: "javascript:alert(1)" },
                            },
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
      ],
    };

    const html = renderReadDoc(doc);
    // Safe link has <a> tag
    expect(html).toContain(
      '<a href="https://example.com" target="_blank" rel="noreferrer">Safe link</a>',
    );
    // Malicious link is stripped to plain text without <a> tag
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain("<span> Malicious link</span>");
  });

  it("renders marks (bold, italic, underline, strike) inside table cell text", () => {
    const doc: JSONContent = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        {
                          type: "text",
                          text: "Formatted",
                          marks: [
                            { type: "bold" },
                            { type: "italic" },
                            { type: "underline" },
                            { type: "strike" },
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
      ],
    };

    const html = renderReadDoc(doc);
    expect(html).toContain(
      "<td><p><span><s><u><em><strong>Formatted</strong></em></u></s></span></p></td>",
    );
  });
});
