import { describe, expect, it } from "vitest";
import "./docxTestKit";
import { previewHtml } from "./htmlImport";
import { findNotes } from "./pasteHtml";
import type { ImportDraft } from "./importLimits";

type Node = { type?: string; text?: string; attrs?: Record<string, unknown>; marks?: { type: string }[]; content?: Node[] };

const docNodes = (draft: ImportDraft) => draft.project.entries[0].content.content as Node[];
const notesOf = (draft: ImportDraft) => draft.project.research?.footnotes ?? [];
const words = (text: string) => text.match(/[\p{L}\p{N}]+/gu)?.map((word) => word.toLocaleLowerCase()) ?? [];

function walk(nodes: Node[], visit: (node: Node) => void) {
  for (const node of nodes) {
    visit(node);
    if (node.content) walk(node.content, visit);
  }
}

const markers = (draft: ImportDraft) => {
  const notes = notesOf(draft);
  const found: string[] = [];
  walk(docNodes(draft), (node) => {
    if (node.type === "footnoteReference") {
      found.push(notes.find((note) => note.id === node.attrs?.id)?.text ?? "missing note");
    }
  });
  return found;
};

const mainWithMarkers = (draft: ImportDraft) => {
  const render = (node: Node): string => {
    if (node.type === "footnoteReference") return "*";
    if (node.type === "hardBreak") return " ";
    if (node.type === "text") return node.text ?? "";
    return (node.content ?? []).map(render).join(" ");
  };
  return docNodes(draft).map(render).join(" ").replace(/\s+/g, " ").trim();
};

function expectVisibleWordsOnce(draft: ImportDraft, expectedText: string) {
  const actual = [
    ...words(mainWithMarkers(draft)),
    ...notesOf(draft).flatMap((note) => words(note.text)),
  ].sort();
  expect(actual).toEqual(words(expectedText).sort());
}

describe("HTML import repairs (IMPORT2)", () => {
  it("keeps a declared link inside sup pointed at its exact note when note ids share a number", async () => {
    const draft = await previewHtml(
      '<p>Intro<sup><a href="#cite_note-A1">[1]</a></sup> First<sup><a class="footnote-ref" href="#cite_note-B1">see testimony here</a></sup> Second</p>' +
        '<section class="footnotes"><ol><li id="cite_note-B1">Note B.</li><li id="cite_note-A1">Note A.</li></ol></section>',
      "declared-link-in-sup.html",
    );

    expect(mainWithMarkers(draft)).toBe("Intro * First * Second");
    expect(markers(draft)).toEqual(["Note A.", "Note B."]);
    expectVisibleWordsOnce(draft, "Intro First Second Note A Note B");
  });

  it("keeps ordinary one to four word links, treats br as a space, and keeps genuine labels as markers", async () => {
    const draft = await previewHtml(
      '<p>Read <a href="#fn1">the full<br>committee report</a> and <a href="#fn2">full report</a> plus <a href="#fn3">testimony</a> before voting.' +
        '<sup><a href="#fn1">[1]</a></sup><a href="#fn2">note 3</a><a href="#fn3">fn. 3</a><a href="#fn3">a</a><a href="#fn3">†</a><sup><a href="#cite_note-9">Ibid., 9</a></sup></p>' +
        '<section class="footnotes"><ol><li id="fn1">First note.</li><li id="fn2">Second note.</li><li id="fn3">Third note.</li><li id="cite_note-9">Fourth note.</li></ol></section>',
      "wordy-links.html",
    );

    expect(mainWithMarkers(draft)).toBe("Read the full committee report and full report plus testimony before voting. * * * * * *");
    expect(markers(draft)).toEqual(["First note.", "Second note.", "Third note.", "Third note.", "Third note.", "Fourth note."]);
    expectVisibleWordsOnce(
      draft,
      "Read the full committee report and full report plus testimony before voting First note Second note Third note Fourth note",
    );
  });

  it("keeps prose in a note even when its link address resembles a return marker", async () => {
    const draft = await previewHtml(
      '<p>Evidence<sup><a href="#fn1">1</a></sup> Next<sup><a id="fnref2" href="#fn2">2</a></sup></p>' +
        '<section class="footnotes"><ol><li id="fn1">Read <a href="#fnref1">the full committee report</a> first.</li>' +
        '<li id="fn2">Second support. <a href="#fnref2">up</a></li></ol></section>',
      "prose-backlink.html",
    );

    expect(mainWithMarkers(draft)).toBe("Evidence * Next *");
    expect(markers(draft)).toEqual(["Read the full committee report first.", "Second support."]);
    expectVisibleWordsOnce(draft, "Evidence Next Read the full committee report first Second support");
  });

  it("keeps direct inline runs around nested blocks in quotes, cells, list items, and containers", async () => {
    const draft = await previewHtml(
      '<blockquote>Quoted <a href="https://example.com">reference link</a> and <sup><a href="#fn1">1</a></sup><p>Nested quote.</p>Tail <strong>after block</strong></blockquote>' +
        '<table><tr><td>Cell <a href="#fn2">direct words</a><p>Nested cell.</p>End <sup><a href="#fn2">2</a></sup></td></tr></table>' +
        '<ul><li>List <a href="#fn3">linked phrase here</a><p>Nested list.</p>End <sup><a href="#fn3">3</a></sup></li></ul>' +
        '<div>Box <em>runs together</em><p>Nested box.</p>End</div>' +
        '<section class="footnotes"><ol><li id="fn1">Quote note.</li><li id="fn2">Cell note.</li><li id="fn3">List note.</li></ol></section>',
      "inline-between-blocks.html",
    );

    expect(markers(draft)).toEqual(["Quote note.", "Cell note.", "List note."]);
    expectVisibleWordsOnce(
      draft,
      "Quoted reference link and Nested quote Tail after block Cell direct words Nested cell End List linked phrase here Nested list End Box runs together Nested box End Quote note Cell note List note",
    );
  });

  it("keeps edge whitespace inside one inline paragraph", async () => {
    const draft = await previewHtml("<b>a</b> <i>b</i><p>next</p>", "inline-edge-space.html");
    const blocks = docNodes(draft);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].content?.map((node) => node.text)).toEqual(["a", " ", "b"]);
    expect(blocks[0].content?.[0].marks?.some((mark) => mark.type === "bold")).toBe(true);
    expect(blocks[0].content?.[1].marks).toBeUndefined();
    expect(blocks[0].content?.[2].marks?.some((mark) => mark.type === "italic")).toBe(true);
    expect(blocks[1].content?.map((node) => node.text)).toEqual(["next"]);
    expectVisibleWordsOnce(draft, "a b next");
  });

  it("recognizes grouped and raised note labels while keeping ordinary one- and two-word links", async () => {
    const items = [
      { id: "cite_note-nb1", label: "[nb 1]", note: "NB note words", marker: true },
      { id: "cite_note-alpha1", label: "[lower-alpha 1]", note: "Alpha note words", marker: true },
      { id: "cite_note-n2", label: "[N 2]", note: "N note words", marker: true },
      { id: "fn1", label: "1, 2", note: "Comma note words", marker: true },
      { id: "fn2", label: "1–3", note: "Range note words", marker: true },
      { id: "fn3", label: "12a", note: "Suffix note words", marker: true },
      { id: "fn4", label: "ref 4", note: "Reference note words", marker: true },
      { id: "fn5", label: "testimony", note: "Raised note words", marker: true, raised: true },
      { id: "fn6", label: "the full committee report", note: "Long note words", marker: false, raised: true },
      { id: "fn7", label: "full report", note: "Report note words", marker: false },
      { id: "fn8", label: "testimony", note: "Word note words", marker: false },
    ];
    const reference = (item: (typeof items)[number]) => {
      const link = `<a href="#${item.id}">${item.label}</a>`;
      return item.raised ? `<sup>${link}</sup>` : link;
    };
    const draft = await previewHtml(
      `<p>Start ${items.map(reference).join(" ")} End</p><section class="footnotes"><ol>${items
        .map((item) => `<li id="${item.id}">${item.note}</li>`)
        .join("")}</ol></section>`,
      "grouped-note-labels.html",
    );

    expect(mainWithMarkers(draft)).toBe("Start * * * * * * * * the full committee report full report testimony End");
    expect(markers(draft)).toEqual(items.filter((item) => item.marker).map((item) => item.note));
    expectVisibleWordsOnce(
      draft,
      "Start End the full committee report full report testimony NB note words Alpha note words N note words Comma note words Range note words Suffix note words Reference note words Raised note words Long note words Report note words Word note words",
    );
  });

  it("uses the same grouped and raised note-label rules when finding pasted notes", () => {
    const source =
      '<p>Read <a id="fnref1" href="#fn1">[lower-alpha 1]</a> and <sup id="fnref2"><a href="#fn2">testimony</a></sup> plus <a href="#fn3">full report</a>.</p>' +
      '<ol><li id="fn1">First paste note. <a href="#fnref1">↩</a></li><li id="fn2">Second paste note. <a href="#fnref2">↩</a></li></ol>';
    const root = new DOMParser().parseFromString(source, "text/html").body;
    const found = findNotes(root);

    expect(found.pairs.map((pair) => pair.text)).toEqual(["First paste note.", "Second paste note."]);
    expect(found.unmatched).toEqual([]);
  });

  it("removes orphan and hyphenated paste returns while keeping prose links", () => {
    const source =
      '<p>Evidence<a id="fnref1" href="#fn1">1</a></p><ol><li id="fn1">Paste note. ' +
      '<a href="#fnref1">↩</a> <a href="#fnref-orphan">↩</a> <a href="#fnref-1">1</a> ' +
      '<a href="#fnref-orphan">return to note</a> <a href="#fnref-1">the full committee report</a></li></ol>';
    const root = new DOMParser().parseFromString(source, "text/html").body;
    const found = findNotes(root);

    expect(found.pairs.map((pair) => pair.text)).toEqual(["Paste note. the full committee report"]);
    expect(found.unmatched).toEqual([]);
  });

  it("drops non-word return links even when their marker id is absent, and keeps prose", async () => {
    const draft = await previewHtml(
      '<p>Evidence<sup><a id="fnref1" href="#fn1">1</a></sup></p>' +
        '<section class="footnotes"><ol><li id="fn1">One note. ' +
        '<a href="#fnref1">[1]</a> <a href="#cite_ref-ghost">↩</a> <a href="#fnref-1">1</a> ' +
        '<a href="#fnref-missing">return to note</a> <a href="#fnref-missing">the full committee report</a>.</li></ol></section>',
      "missing-and-hyphenated-backlinks.html",
    );

    expect(markers(draft)).toEqual(["One note. the full committee report."]);
    expect(notesOf(draft).map((note) => note.text.replace(/\s+/g, " ").trim())).toEqual([
      "One note. the full committee report.",
    ]);
    expectVisibleWordsOnce(draft, "Evidence One note the full committee report");
  });

  it("does not make a paragraph from a break alone between blocks", async () => {
    const draft = await previewHtml("<div><p>Before.</p><br><p>After.</p></div>", "break-between-blocks.html");
    const blocks = docNodes(draft);

    expect(blocks.map((block) => block.type)).toEqual(["paragraph", "paragraph"]);
    expect(blocks.map((block) => block.content?.map((node) => node.text).join(""))).toEqual(["Before.", "After."]);
  });

  it("trims only the edges of each inline run around a nested block", async () => {
    const draft = await previewHtml(
      "<blockquote>\n    Words <b>stay</b>   joined \n    <p>Nested block</p>\n    Tail <i>end</i>  \n</blockquote>",
      "indented-mixed-blocks.html",
    );
    const quote = docNodes(draft)[0].content ?? [];

    expect(quote.map((block) => block.type)).toEqual(["paragraph", "paragraph", "paragraph"]);
    expect(quote[0].content?.map((node) => node.text)).toEqual(["Words ", "stay", "   joined"]);
    expect(quote[0].content?.[1].marks?.some((mark) => mark.type === "bold")).toBe(true);
    expect(quote[1].content?.map((node) => node.text)).toEqual(["Nested block"]);
    expect(quote[2].content?.map((node) => node.text)).toEqual(["Tail ", "end"]);
    expect(quote[2].content?.[1].marks?.some((mark) => mark.type === "italic")).toBe(true);
  });

  it("keeps the space beside a note marker that begins or ends an inline run", async () => {
    const draft = await previewHtml(
      '<div><a href="#fn1">1</a> starts here<p>Nested block</p>ends here <a href="#fn1">1</a></div><section class="footnotes"><ol><li id="fn1">A note.</li></ol></section>',
      "marker-at-the-edge.html",
    );
    const texts = docNodes(draft).map((block) => block.content?.map((node) => node.text ?? "*").join(""));
    expect(texts[0]).toBe("* starts here");
    expect(texts[2]).toBe("ends here *");
  });

  it("keeps an image nested in an inline link between blocks", async () => {
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const draft = await previewHtml(
      `<div>Before <a href="https://example.com"><img src="data:image/png;base64,${png}" alt="Linked picture"></a><p>Nested block</p>After</div>`,
      "inline-linked-picture.html",
    );
    const blocks = docNodes(draft);
    expect(blocks.map((block) => block.type)).toEqual(["paragraph", "image", "paragraph", "paragraph"]);
    expect(blocks[1].attrs?.alt).toBe("Linked picture");
    expect(draft.counts.images).toBe(1);
    expect(draft.assets).toHaveLength(1);
  });

  it("counts each li once when a footnotes list is also a footnotes container", async () => {
    const draft = await previewHtml(
      '<p>Evidence<sup><a href="#fn1">1</a></sup></p>' +
        '<section class="footnotes"><ol class="footnotes-list"><li id="fn1">Original testimony.</li></ol></section>',
      "nested-footnotes-container.html",
    );

    expect(draft.counts.notes).toBe(1);
    expect(draft.warnings).toEqual([]);
    expect(notesOf(draft).map((note) => note.text)).toEqual(["Original testimony."]);
    expect(markers(draft)).toEqual(["Original testimony."]);
    expectVisibleWordsOnce(draft, "Evidence Original testimony");
  });

  it("keeps every source word once across Word, Google Docs, Pandoc, Wikipedia, and WordPress note forms", async () => {
    const formats = [
      {
        name: "Word",
        noteId: (n: number) => `_ftn${n}`,
        refId: (n: number) => `_ftnref${n}`,
        wrap: (li: string) => `<div class="footnotes"><ol>${li}</ol></div>`,
        declaration: "",
      },
      {
        name: "Google Docs",
        noteId: (n: number) => `ftnt${n}`,
        refId: (n: number) => `ftntref${n}`,
        wrap: (li: string) => `<ol class="footnotes-list">${li}</ol>`,
        declaration: "",
      },
      {
        name: "Pandoc",
        noteId: (n: number) => `fn${n}`,
        refId: (n: number) => `fnref${n}`,
        wrap: (li: string) => `<section role="doc-endnotes"><ol>${li}</ol></section>`,
        declaration: "",
      },
      {
        name: "Wikipedia",
        noteId: (n: number) => `cite_note-Source-${n}`,
        refId: (n: number) => `cite_ref-Source-${n}`,
        wrap: (li: string) => `<section class="footnotes"><ol class="references">${li}</ol></section>`,
        declaration: "",
      },
      {
        name: "WordPress classic",
        noteId: (n: number) => `fn${n}`,
        refId: (n: number) => `fnref${n}`,
        wrap: (li: string) => `<section class="footnotes"><ol>${li}</ol></section>`,
        declaration: " class=" + '"footnote-ref"',
      },
      {
        name: "WordPress block",
        noteId: (n: number) => `fn:${n}`,
        refId: (n: number) => `fnref:${n}`,
        wrap: (li: string) => `<div class="footnotes"><ol class="footnotes-list">${li}</ol></div>`,
        declaration: "",
      },
    ];
    const phrases = [
      "witness",
      "full report",
      "complete committee record",
      "the full committee report",
      "the earlier complete committee report",
    ];
    const cases = formats.flatMap((format, formatIndex) =>
      phrases.map((phrase, phraseIndex) => {
        const n = phraseIndex + 1;
        const noteId = format.noteId(n);
        const refId = format.refId(n);
        const key = `source${formatIndex + 1}${n}`;
        const noteText = `${key} note words`;
        const phraseHtml = phraseIndex >= 3 ? phrase.replace(" ", "<br>") : phrase;
        const marker = `<sup><a${format.declaration} id="${refId}" href="#${noteId}">[${n}]</a></sup>`;
        return {
          filename: `${format.name.toLowerCase().replace(/\s+/g, "-")}-${n}.html`,
          html:
            `<article><p>${key} <a href="#${noteId}">${phraseHtml}</a> remains ${marker}</p>` +
            format.wrap(`<li id="${noteId}">${noteText}</li>`) +
            `</article>`,
          expected: `${key} ${phrase} remains ${noteText}`,
          noteText,
        };
      }),
    );
    expect(cases).toHaveLength(30);

    for (const sample of cases) {
      const draft = await previewHtml(sample.html, sample.filename);
      expectVisibleWordsOnce(draft, sample.expected);
      expect(markers(draft), sample.filename).toEqual([sample.noteText]);
    }
  });
});
