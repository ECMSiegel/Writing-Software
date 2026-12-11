import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReadDocument } from "./ReadDocument";

const doc = {
  type: "doc",
  content: [{ type: "paragraph", content: [
    { type: "text", text: "Claim " },
    { type: "footnoteReference", attrs: { id: "c1" } },
    { type: "text", text: " and " },
    { type: "footnoteReference", attrs: { id: "n1" } },
  ] }],
};
const html = (props: Record<string, unknown>) =>
  renderToStaticMarkup(createElement(ReadDocument, { content: doc, numbers: { n1: 1 }, ...props }));

describe("ReadDocument inline citations", () => {
  it("draws the parts as normal text for those ids and a number for the rest", () => {
    const out = html({ inline: { c1: [{ text: "(Okafor, " }, { text: "Title", italic: true }, { text: ")" }] } });
    expect(out).toContain("(Okafor, <i>Title</i>)");
    expect(out).not.toContain("<sup data-footnote-id=\"c1\"");
    expect(out).toContain("<sup data-footnote-id=\"n1\"");
    expect(out).toContain(">1</sup>");
  });
  it("a later mark of a cluster (no parts) draws nothing", () => {
    expect(html({ inline: { c1: [] } })).not.toContain("data-footnote-id=\"c1\"><sup");
    expect(html({ inline: { c1: [] } })).toContain("<span data-footnote-id=\"c1\"></span>");
  });
  it("without the prop the output is today's: a numbered sup for every mark", () => {
    const out = html({ numbers: { c1: 1, n1: 2 } });
    expect(out).toContain("<sup data-footnote-id=\"c1\" tabindex=\"0\" role=\"doc-noteref\">1</sup>");
    expect(out).toContain("<sup data-footnote-id=\"n1\" tabindex=\"0\" role=\"doc-noteref\">2</sup>");
  });
});
