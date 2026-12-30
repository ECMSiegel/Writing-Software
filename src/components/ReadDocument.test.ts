import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { JSONContent } from "@tiptap/react";
import { drawnSizes } from "../assets/pictures";
import { ReadDocument } from "./ReadDocument";

const ID = "a".repeat(64);

const p = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const cell = (
  type: "tableHeader" | "tableCell",
  text: string,
  attrs = {},
): JSONContent => ({
  type,
  attrs: { colspan: 1, rowspan: 1, ...attrs },
  content: [p(text)],
});

function render(
  doc: JSONContent,
  resolveAsset?: (id: string) => Promise<string | null>,
) {
  return renderToStaticMarkup(
    React.createElement(ReadDocument, {
      content: doc,
      numbers: {},
      resolveAsset,
    }),
  );
}

describe("ReadDocument node rendering", () => {
  it("renders tables with table, tbody, tr, th, td elements", () => {
    const tableDoc: JSONContent = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                cell("tableHeader", "Col A"),
                cell("tableHeader", "Col B"),
              ],
            },
            {
              type: "tableRow",
              content: [cell("tableCell", "Val 1"), cell("tableCell", "Val 2")],
            },
          ],
        },
      ],
    };

    const html = render(tableDoc);
    expect(html).toContain("<table><tbody>");
    expect(html).toContain(
      "<tr><th><p><span>Col A</span></p></th><th><p><span>Col B</span></p></th></tr>",
    );
    expect(html).toContain(
      "<tr><td><p><span>Val 1</span></p></td><td><p><span>Val 2</span></p></td></tr>",
    );
    expect(html).toContain("</tbody></table>");
  });

  it("renders colSpan and rowSpan on table cells when greater than 1", () => {
    const tableDoc: JSONContent = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                cell("tableHeader", "Span Header", {
                  colspan: 2,
                  rowspan: 1,
                }),
              ],
            },
            {
              type: "tableRow",
              content: [
                cell("tableCell", "Span Cell", { colspan: 1, rowspan: 3 }),
              ],
            },
          ],
        },
      ],
    };

    const html = render(tableDoc);
    expect(html.toLowerCase()).toContain('<th colspan="2">');
    expect(html.toLowerCase()).toContain('<td rowspan="3">');
  });

  it("renders image with fallback alt text span when no resolveAsset is provided", () => {
    const imageDoc: JSONContent = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: { assetId: ID, alt: "A mountain landscape" },
        },
      ],
    };

    const html = render(imageDoc);
    expect(html).toContain(`<figure class="doc-image" data-asset-id="${ID}">`);
    expect(html).toContain(
      '<span class="doc-image-alt">A mountain landscape</span>',
    );
    expect(html).not.toContain("<img");
  });

  it("renders default 'Image' fallback when image has empty alt text", () => {
    const imageDoc: JSONContent = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: { assetId: ID, alt: "" },
        },
      ],
    };

    const html = render(imageDoc);
    expect(html).toContain('<span class="doc-image-alt">Image</span>');
  });

  it("renders text swatches, justified paragraphs, captions, and column widths", () => {
    const html = render({
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { textAlign: "justify" },
          content: [{ type: "text", text: "Marked", marks: [{ type: "textFormat", attrs: { color: "blue", highlight: "yellow" } }] }],
        },
        { type: "image", attrs: { assetId: ID, alt: "Chart", caption: "Figure 1" } },
        { type: "table", content: [{ type: "tableRow", content: [cell("tableCell", "Wide", { colwidth: [180] })] }] },
      ],
    });
    expect(html).toContain('style="text-align:justify"');
    expect(html).toContain("light-dark(#1555b8, #8db8ff)");
    expect(html).toContain("light-dark(#fff0a0, #5c4d00)");
    expect(html).toContain("<figcaption>Figure 1</figcaption>");
    expect(html).toContain('style="width:180px"');
  });

  it("draws the links an import keeps as links: mail, and a web address in capitals (NOTE14)", () => {
    const link = (href: string) => ({ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href } }] }] });
    const hrefs = ["mailto:ann@example.org", "HTTP://EXAMPLE.ORG/a", "https://example.org", "javascript:alert(1)", "file:///etc"];
    const html = render({ type: "doc", content: hrefs.map(link) });
    expect([...html.matchAll(/<a href="([^"]*)"/g)].map((m) => m[1])).toEqual(hrefs.slice(0, 3));
  });

  it("draws raised and lowered words as the editor does", () => {
    const word = (text: string, type: string) => ({ type: "text", text, marks: [{ type }] });
    const html = render({ type: "doc", content: [{ type: "paragraph", content: [word("2", "superscript"), word("3", "subscript")] }] });
    expect(html).toContain('<sup class="script">2</sup>');
    expect(html).toContain('<sub class="script">3</sub>');
  });

  it("draws a level N heading as hN with headingLevels, and as h2 or h3 without", () => {
    const content = { type: "doc", content: [1, 2, 3, 4, 5, 6].map((level) => ({ type: "heading", attrs: { level }, content: [{ type: "text", text: "x" }] })) };
    const tags = (headingLevels?: "exact") =>
      renderToStaticMarkup(React.createElement(ReadDocument, { content, numbers: {}, headingLevels })).match(/<h\d/g);
    expect(tags("exact")).toEqual(["<h1", "<h2", "<h3", "<h4", "<h5", "<h6"]);
    expect(tags()).toEqual(["<h2", "<h3", "<h3", "<h3", "<h3", "<h3"]);
  });
});

it("keeps the room of a picture seen before only when the picture can come: a saved version reads none", () => {
  drawnSizes.set("seen", { width: 600, height: 400 });
  const content = { type: "doc", content: [{ type: "image", attrs: { assetId: "seen", alt: "A map" } }] };
  expect(render(content)).toContain("A map");
  expect(render(content, async () => null)).toContain("aspect-ratio:600 / 400");
});
