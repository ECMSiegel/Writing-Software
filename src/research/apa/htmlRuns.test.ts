import { describe, expect, it } from "vitest";
import { htmlToRuns } from "./htmlRuns";

describe("htmlToRuns", () => {
  it("plain text is one run", () => {
    expect(htmlToRuns("Okafor, T. (2019).")).toEqual([{ text: "Okafor, T. (2019)." }]);
  });
  it("<i> makes an italic run and keeps the text around it", () => {
    expect(htmlToRuns("Okafor (2019). <i>Tidal pools</i>. Press.")).toEqual([
      { text: "Okafor (2019). " },
      { text: "Tidal pools", italic: true },
      { text: ". Press." },
    ]);
  });
  it("a span with font-style normal switches italics off inside italics", () => {
    expect(htmlToRuns('<i>Why <span style="font-style:normal;">x</span> matters</i>')).toEqual([
      { text: "Why ", italic: true },
      { text: "x" },
      { text: " matters", italic: true },
    ]);
  });
  it("a span with font-style italic switches italics on", () => {
    expect(htmlToRuns('a <span style="font-style: italic">b</span> c')).toEqual([{ text: "a " }, { text: "b", italic: true }, { text: " c" }]);
  });
  it("looks through other tags and joins runs that end up with the same look", () => {
    expect(htmlToRuns('<div class="csl-entry">A <b>B</b> <a href="x">C</a><br/>D</div>')).toEqual([{ text: "A B CD" }]);
  });
  it("decodes entities, including numeric ones, and turns a no-break space into a space", () => {
    expect(htmlToRuns("Okafor &#38; Lindqvist &amp; &lt;i&gt; &#x201C;q&#8221; a&nbsp;b c")).toEqual([
      { text: "Okafor & Lindqvist & <i> “q” a b c" },
    ]);
  });
  it("trims the ends and drops empty runs", () => {
    expect(htmlToRuns('  <div class="csl-entry">  <i>A</i>.  </div>\n')).toEqual([{ text: "A", italic: true }, { text: "." }]);
    expect(htmlToRuns("")).toEqual([]);
    expect(htmlToRuns("<i></i>")).toEqual([]);
  });
  it("an unmatched closing tag does not break later text", () => {
    expect(htmlToRuns("a</i></i><i>b</i>")).toEqual([{ text: "a" }, { text: "b", italic: true }]);
  });
});
