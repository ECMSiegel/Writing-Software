// Nothing a reader sees in an HTML file may be missing after the import without a word to the writer.
import { describe, expect, it } from "vitest";
import "./docxTestKit"; // installs the parser stand-in
import { previewHtml } from "./htmlImport";
import { projectMarkdown } from "../export/textExport";
import type { ImportDraft } from "./importLimits";

type Node = { type?: string; text?: string; attrs?: Record<string, unknown>; marks?: { type: string }[]; content?: Node[] };

const blocksOf = (draft: ImportDraft) => draft.project.entries[0].content.content as Node[];
const notesOf = (draft: ImportDraft) => (draft.project.research?.footnotes ?? []).map((note) => note.text);

/** The document written short: `p(words)`, `img(alt)`, `ul[li[...]]`; a marker is `^` and its note, a line break `/`. */
function shape(draft: ImportDraft): string {
  const notes = draft.project.research?.footnotes ?? [];
  const names: Record<string, string> = { paragraph: "p", heading: "h", codeBlock: "code", bulletList: "ul", orderedList: "ol", listItem: "li", blockquote: "quote", table: "table", tableRow: "tr", tableCell: "td", horizontalRule: "hr" };
  const draw = (node: Node): string => {
    if (node.type === "text") return node.text!;
    if (node.type === "hardBreak") return "/";
    if (node.type === "footnoteReference") return `^${notes.find((note) => note.id === node.attrs!.id)?.text ?? "?"}`;
    if (node.type === "image") return `img(${node.attrs!.alt})`;
    const inside = (node.content ?? []).map(draw);
    const name = names[node.type!] ?? node.type!;
    return /^(?:paragraph|heading|codeBlock)$/.test(node.type!) ? `${name}(${inside.join("")})` : `${name}[${inside.join(" ")}]`;
  };
  return blocksOf(draft).map(draw).join(" ");
}

const read = (html: string) => previewHtml(html, "a.html");

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const img = (alt: string) => `<img src="${PNG}" alt="${alt}">`;
const notes = (...items: [id: string, words: string][]) =>
  `<section class="footnotes"><ol>${items.map(([id, words]) => `<li id="${id}">${words}</li>`).join("")}</ol></section>`;
const AMBIGUOUS = "A note number could mean more than one note; it was left as plain text.";

describe("a marker cites its own note", () => {
  const two = notes(["fn1", "Alpha"], ["cite_note-B1", "Beta"]);

  it("goes by the id it declares before any number", async () => {
    const draft = await read(`<p>First<a href="#fn1">1</a> again<sup data-footnote-id="fn1">1</sup> second<a href="#cite_note-B1">2</a></p>${two}`);
    expect(shape(draft)).toBe("p(First^Alpha again^Alpha second^Beta)");
    expect(draft.warnings).toEqual([]);
  });

  it("goes by the id the raised box declares, whatever the link inside it says", async () => {
    const draft = await read(`<p>a<sup data-footnote-id="fn1"><a href="#cite_note-B1">1</a></sup></p>${two}`);
    expect(shape(draft)).toBe("p(a^Alpha)");
  });

  it("finds the note by either of the two ids an item carries", async () => {
    const draft = await read(
      `<p>a<sup data-footnote-id="k7">*</sup>b<a href="#fn3">3</a></p><section class="footnotes"><ol><li id="fn3" data-footnote-id="k7">Both</li></ol></section>`,
    );
    expect(shape(draft)).toBe("p(a^Bothb^Both)");
    expect(notesOf(draft)).toEqual(["Both"]);
  });

  it("does not guess between two notes that share a number, and says so", async () => {
    const lists = notes(["footnote-1", "Alpha"], ["cite_note-B1", "Beta"]);
    for (const marker of [`<sup class="footnote-ref">1</sup>`, `<sup><a href="#fn1">1</a></sup>`, `<a class="footnote-ref" href="#fn1">1</a>`]) {
      const draft = await read(`<p>a${marker}</p>${lists}`);
      expect(shape(draft), marker).toBe("p(a1)");
      expect(notesOf(draft), marker).toEqual(["Alpha", "Beta"]);
      expect(draft.warnings, marker).toContain(AMBIGUOUS);
    }
  });

  it("takes a nameless marker's number only when the marker is a number", async () => {
    const draft = await read(`<p>a<span class="footnote-ref">p. 4</span> b<sup class="footnote-ref">[4]</sup></p>${notes(["fn4", "Fourth."])}`);
    expect(shape(draft)).toBe("p(a^p. 4 b^Fourth.)");
  });

  it("does not take a number out of a cite_note name", async () => {
    const draft = await read(`<p>a<a class="footnote-ref" href="#cite_note-X2">x</a></p>${notes(["fn2", "Alpha"])}`);
    expect(shape(draft)).not.toContain("^Alpha");
  });

  it("reads two markers in one declared box one by one", async () => {
    const draft = await read(`<p>a<sup class="footnote-ref"><a href="#fn1">1</a>, <a href="#fn2">2</a></sup></p>${notes(["fn1", "One."], ["fn2", "Two."])}`);
    expect(shape(draft)).toBe("p(a^One., ^Two.)");
    expect(draft.warnings).toEqual([]);
  });

  it("cites a note of the marker's own words again by its id", async () => {
    const draft = await read(`<p>a<span data-footnote-id="s">The whole note.</span> b<sup data-footnote-id="s">1</sup></p>`);
    expect(shape(draft)).toBe("p(a^The whole note. b^The whole note.)");
  });

  it("keeps the words of two self-made notes whose ids share a number", async () => {
    const draft = await read(`<p>a<span data-footnote-id="n-1">North</span> b<span data-footnote-id="m-1">South</span> c<span data-footnote-id="n-1">North</span></p>`);
    expect(shape(draft)).toBe("p(a^North b^South c^North)");
    expect(notesOf(draft)).toEqual(["North", "South"]);
  });

  it("makes no note out of the number when the marker leads to words that stay in the text", async () => {
    const draft = await read(`<p>a<sup class="footnote-ref"><a href="#fn1">1</a></sup></p><section class="footnotes"><p id="fn1">Vanishing</p></section>`);
    expect(shape(draft)).toBe("p(a1) p(Vanishing)");
    expect(notesOf(draft)).toEqual([]);
  });
});

describe("an endnote section keeps what does not become a note", () => {
  it("keeps a note written as a paragraph", async () => {
    const draft = await read(`<p>Lead</p><section role="doc-endnotes"><p id="fn1">Vanishing</p></section>`);
    expect(shape(draft)).toBe("p(Lead) p(Vanishing)");
  });

  it("keeps the words round a list of notes", async () => {
    const draft = await read(
      `<p>Lead<a href="#fn1">1</a></p><section class="footnotes"><h2>Notes</h2><p>All dates are new style.</p><ol><li id="fn1">One.</li></ol><p>End.</p></section>`,
    );
    expect(shape(draft)).toBe("p(Lead^One.) h(Notes) p(All dates are new style.) p(End.)");
    expect(notesOf(draft)).toEqual(["One."]);
  });

  it("reads a list item inside a note as part of that note, and only once", async () => {
    const draft = await read(`<p>Lead<a href="#fn1">1</a></p>${notes(["fn1", "Outer<ul><li>inner</li></ul>"])}`);
    expect(notesOf(draft)).toEqual(["Outer\n\ninner"]);
    expect(draft.warnings).toEqual([]);
  });

  it("still reads a note with an id of its own that stands inside a group", async () => {
    const draft = await read(
      `<p>a<a href="#fn1">1</a></p><section class="footnotes"><ol><li>Chapter one<ol><li id="fn1">Inner.</li></ol></li></ol></section>`,
    );
    expect(shape(draft)).toBe("p(a^Inner.)");
    expect(notesOf(draft)).toEqual(["Chapter one", "Inner."]);
  });

  it("goes with the heading over its notes when that is all it still holds", async () => {
    const draft = await read(
      `<p>Lead<a href="#fn1">1</a></p><section class="footnotes"><h2 class="sr-only">Footnotes</h2><ol><li id="fn1">One.</li></ol></section>`,
    );
    expect(shape(draft)).toBe("p(Lead^One.)");
  });

  it("goes with its rule and its empty list when every word became a note", async () => {
    const draft = await read(
      `<p>Lead<a href="#fn1">1</a></p><section class="footnotes"><hr><ol class="footnotes-list"><li id="fn1">One. <a href="#fnref1">↩</a></li></ol></section>`,
    );
    expect(shape(draft)).toBe("p(Lead^One.)");
  });
});

describe("table captions and preformatted passages", () => {
  it("keeps a table's caption as a paragraph before it", async () => {
    const draft = await read(`<table><caption>Key <b>losses</b></caption><tr><td>A</td></tr></table>`);
    expect(shape(draft)).toBe("p(Key losses) table[tr[td[p(A)]]]");
    expect(blocksOf(draft)[0].content?.[1].marks).toEqual([{ type: "bold" }]);
  });

  it("keeps the caption of a table with no rows, and takes an empty table", async () => {
    expect(shape(await read(`<table><caption>Only this</caption></table>`))).toBe("p(Only this)");
    expect(shape(await read(`<p>a</p><table></table>`))).toBe("p(a)");
  });

  it("reads all of a preformatted passage in its order", async () => {
    expect(shape(await read(`<pre>before <code>middle</code> after</pre>`))).toBe("code(before middle after)");
    // (The test parser drops a newline that stands alone between two tags; the browser spec has that shape.)
    expect(shape(await read(`<pre><code>one\n</code><code>two</code></pre>`))).toBe("code(one\ntwo)");
    expect(shape(await read(`<pre>one<br>two<div>three</div></pre>`))).toBe("code(one\ntwo\nthree)");
    // The line end before the closing tag is the file's, as a browser shows it; a second one is an empty line.
    expect(shape(await read(`<pre><code>one\n</code></pre>`))).toBe("code(one)");
    expect(shape(await read(`<pre>one\n\n</pre>`))).toBe("code(one\n)");
  });

  it("puts a picture of a preformatted passage after it", async () => {
    expect(shape(await read(`<pre>x ${img("in-pre")}</pre>`))).toBe("code(x ) img(in-pre)");
  });
});

describe("a note's paragraphs and line breaks stay apart", () => {
  const html = `<p>A<a href="#fn1">1</a></p>${notes(["fn1", "<p>First</p>\n  <p>Second<br>Third</p>"])}`;

  it("in the note and in Markdown", async () => {
    const draft = await read(html);
    expect(notesOf(draft)).toEqual(["First\n\nSecond\nThird"]);
    const markdown = projectMarkdown(draft.project);
    expect(markdown).not.toContain("FirstSecond");
    expect(markdown).not.toContain("SecondThird");
  });

  it("in a note that the marker itself holds", async () => {
    const draft = await read(`<p>A<span data-footnote-id="s"><span>One</span><br><span>Two</span></span></p>`);
    expect(notesOf(draft)).toEqual(["One\nTwo"]);
  });

  it("keeps a space that must not break", async () => {
    const draft = await read(`<p>A<a href="#fn1">1</a></p>${notes(["fn1", "p.\u00a04   and\n   more"])}`);
    expect(notesOf(draft)).toEqual(["p.\u00a04 and more"]);
  });
});

describe("pictures in headings, lists, cells and notes", () => {
  const omitted = (src: string) => `Image reference (${src}) was omitted.`;

  it("are said to be left out where they cannot come", async () => {
    const draft = await read(
      `<h2><img src="test.png" alt="plot"/>Data</h2><ul><li><img src="missing.jpg"/>test</li></ul><table><tr><td><img src="cell.png">x</td></tr></table>`,
    );
    expect(draft.warnings).toEqual([omitted("test.png"), omitted("missing.jpg"), omitted("cell.png")]);
    expect(shape(draft)).toBe("h(Data) ul[li[p(test)]] table[tr[td[p(x)]]]");
  });

  it("come along in a heading, before it or after it", async () => {
    const draft = await read(`<h2>${img("first")} Data ${img("then")}</h2><h3>${img("alone")}</h3>`);
    expect(shape(draft)).toBe("img(first) h(Data) img(then) img(alone)");
    expect(draft.assets).toHaveLength(3);
  });

  it("come along in a list item and a cell, with the words round them", async () => {
    const draft = await read(`<ul><li>one ${img("l")} two</li><li>${img("first")}three</li></ul><table><tr><td>cell${img("c")}</td></tr></table>`);
    expect(shape(draft)).toBe("ul[li[p(one) img(l) p(two)] li[p() img(first) p(three)]] table[tr[td[p(cell) img(c)]]]");
  });

  it("each come along in a paragraph, where they stood", async () => {
    const draft = await read(`<p>a ${img("1")} b <em>${img("2")}</em> c</p><p><img src="gone.png"><br>Under it</p>`);
    expect(shape(draft)).toBe("p(a) img(1) p(b) img(2) p(c) p(/Under it)");
  });

  it("is not swallowed with a raised marker", async () => {
    const draft = await read(`<p>a<sup>${img("s")}<a href="#fn1">1</a></sup></p>${notes(["fn1", "One."])}`);
    expect(shape(draft)).toBe("p(a) img(s) p(^One.)");
  });

  it("in a note is said to be left out", async () => {
    const draft = await read(`<p>a<a href="#fn1">1</a></p>${notes(["fn1", `See ${img("n")} this. <a href="#fnref1"><img src="back.png" alt="↩"></a>`])}`);
    expect(notesOf(draft)).toEqual(["See this."]);
    expect(draft.warnings).toEqual(["A picture inside a note was omitted."]);
  });

  it("says that a drawing is left out, in the text and in a note", async () => {
    const draft = await read(`<p>a<svg><circle></circle></svg></p>`);
    expect(draft.warnings).toEqual(["A drawing (SVG) was omitted."]);
    const noted = await read(`<p>a<a href="#fn1">1</a></p>${notes(["fn1", "Map <svg><circle></circle></svg>"])}`);
    expect(noted.warnings).toEqual(["A drawing (SVG) was omitted."]);
  });
});

describe("marks and shapes the editor cannot hold do not stop the import", () => {
  const pieces = async (html: string) => (await read(html)).project.entries[0].content.content![0].content!.map((node) => [node.text, (node.marks ?? []).map((mark) => mark.type).join(" ")]);

  it("takes a mark said twice once", async () => {
    expect(await pieces(`<p><b>bold <b>really</b></b></p>`)).toEqual([["bold ", "bold"], ["really", "bold"]]);
    expect(await pieces(`<p><em><i>x</i></em></p>`)).toEqual([["x", "italic"]]);
  });

  it("keeps code alone, and a link's address before the code face", async () => {
    expect(await pieces(`<p><strong><code>x</code></strong></p>`)).toEqual([["x", "code"]]);
    expect(await pieces(`<p><a href="https://example.com/"><code>y</code></a></p>`)).toEqual([["y", "link"]]);
  });

  it("opens a list item that begins with a list or a picture", async () => {
    expect(shape(await read(`<ul><li><ul><li>B</li></ul></li></ul>`))).toBe("ul[li[p() ul[li[p(B)]]]]");
    expect(shape(await read(`<ul><li>${img("x")}<p>t</p></li></ul>`))).toBe("ul[li[p() img(x) p(t)]]");
    expect(shape(await read(`<ul><li><table><tr><td>A</td></tr></table></li></ul>`))).toBe("ul[li[p() table[tr[td[p(A)]]]]]");
  });

  it("takes an empty list", async () => {
    expect(shape(await read(`<p>a</p><ul></ul><ol> </ol>`))).toBe("p(a)");
  });
});

describe("words that stand beside a list's items, or in boxes the importer did not know", () => {
  it("keeps a list written straight inside a list", async () => {
    expect(shape(await read(`<ul><li>A</li><ul><li>B</li></ul><li>C</li></ul>`))).toBe("ul[li[p(A) ul[li[p(B)]]] li[p(C)]]");
  });

  it("keeps words that stand before the first item", async () => {
    expect(shape(await read(`<ol><p>Heading of a kind</p><li>A</li></ol>`))).toBe("ol[li[p(Heading of a kind)] li[p(A)]]");
  });

  it("keeps the paragraphs of main, definition lists and details apart", async () => {
    expect(shape(await read(`<main><h1>Title</h1><p>one</p><p>two</p></main>`))).toBe("h(Title) p(one) p(two)");
    expect(shape(await read(`<dl><dt>Term</dt><dd>Meaning</dd></dl>`))).toBe("p(Term) p(Meaning)");
    expect(shape(await read(`<details><summary>Ask</summary>Answer</details>`))).toBe("p(Ask) p(Answer)");
  });
});
