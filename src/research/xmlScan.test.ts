import { describe, expect, it, vi } from "vitest";
import { expectLinear, repeatTo } from "../test/expectLinear";
import { scanXml, xmlAttribute, xmlUnescape } from "./xmlScan";

function collect(text: string) {
  const out: string[] = [];
  scanXml(text, {
    open: (name, attrs, self) => out.push(`<${name}${attrs ? " " + attrs.trim() : ""}${self ? "/" : ""}>`),
    close: (name) => out.push(`</${name}>`),
    text: (value, cdata) => out.push(cdata ? `[${value}]` : value),
  });
  return out;
}

vi.setConfig({ testTimeout: 120_000 }); // expectLinear runs eight timed passes; the 30 s backstop is the hang guard
describe("xmlScan", () => {
  it("reads tags, text, CDATA and skips comments, declarations and doctypes", () => {
    expect(collect(`<?xml v?><!DOCTYPE a [<!ENTITY e "x">]><A b="1">hi &amp; <!-- c --><![CDATA[<raw>]]><br/></A>`))
      .toEqual(["]>", "<a b=\"1\">", "hi &amp; ", "[<raw>]", "<br/>", "</a>"]);
  });
  it("reads attributes without expanding anything", () => {
    expect(xmlAttribute(` face='x' name="Book Section" `, "name")).toBe("Book Section");
    expect(xmlAttribute(`name="unclosed`, "name")).toBeUndefined();
    expect(xmlUnescape("&xxe; &amp; &#65;")).toBe("&xxe; & A");
  });
  it("decodes each reference once: a written-out '&' starts no second one", () => {
    expect(xmlUnescape("&#38;lt; &#x26;lt; &#x26;#60; &#38;amp; &amp;lt; &#X41;")).toBe("&lt; &lt; &#60; &amp; &lt; A");
  });
  it("folds stray '<' characters into the surrounding text", () => {
    expect(collect("<a>1 < 2 <<3</a>")).toEqual(["<a>", "1 < 2 <<3", "</a>"]);
  });
  it.each([
    ["unclosed '<record>'", "<record>"],
    ["repeated '<!--'", "<!--"],
    ["repeated '<a href=\"'", "<a href=\""],
    ["a flood of '<'", "<"],
    ["a 2 MB XMP packet of '<dc:title '", "<dc:title "],
  ])("scales linearly on %s", async (_label, pattern) => {
    await expectLinear(
      (text: string) => scanXml(text, { open() {}, close() {}, text() {} }),
      (size) => repeatTo(pattern, size),
    );
  });
});
