import { describe, expect, it } from "vitest";
import "./docxTestKit"; // installs the parser stand-in
import { previewHtml } from "./htmlImport";

type Node = { type?: string; text?: string; content?: Node[] };
const LEFT_OUT = "Parts the page itself hides were left out.";
/** The blocks' words, "*" for a note's marker; the notes; what the preview says. */
async function read(html: string) {
  const draft = await previewHtml(html, "a.html");
  const words = (n: Node): string => (n.type === "footnoteReference" ? "*" : (n.text ?? (n.content ?? []).map(words).join("")));
  return {
    text: (draft.project.entries[0].content.content as Node[]).map(words).filter(Boolean),
    notes: (draft.project.research?.footnotes ?? []).map((n) => n.text),
    said: draft.warnings,
  };
}
const list = (...items: string[]) => `<section class="footnotes"><ol>${items.join("")}</ol></section>`;
const cite = (goal: string) => `<sup><a href="#${goal}">1</a></sup>`;

describe("what a web page hides", () => {
  it("is left out, and the preview says so once", async () => {
    for (const how of ["hidden", 'style="display:none"', 'style="color: red; DISPLAY : none !important"', 'style="visibility:hidden"'])
      expect(await read(`<p>Amount: <span ${how}>$50</span>$25</p><div ${how}><p>Old</p><table><tr><td>words</td></tr></table></div><ul><li ${how}>a</li><li>b</li></ul>`), how)
        .toEqual({ text: ["Amount: $25", "b"], notes: [], said: [LEFT_OUT] });
  });

  it("is only what is hidden: shown again, or nothing in it, changes and says nothing", async () => {
    expect(await read('<p hidden style="display:block">a</p><p style="display:none;display:inline">b</p><div style="visibility:hidden"><p style="visibility:visible">c</p></div><p>d<span hidden></span></p>'))
      .toEqual({ text: ["a", "b", "c", "d"], notes: [], said: [] });
  });

  it("takes its markers and its own notes with it", async () => {
    expect(await read(`<div hidden><p>Old${cite("fn1")}</p>${list('<li id="fn1">Old note.</li>')}</div><p>New${cite("fn1")}</p>${list('<li id="fn1">New note.</li>')}`))
      .toEqual({ text: ["New*"], notes: ["New note."], said: [LEFT_OUT] });
    expect(await read(`<p>New <span hidden>old${cite("fn1")}</span></p>`)).toEqual({ text: ["New"], notes: [], said: [LEFT_OUT] });
    expect((await read(`<p>New${cite("fn1")}</p>${list('<li id="fn1">Seen<span hidden> unseen</span></li>')}`)).notes).toEqual(["Seen"]);
  });
});

describe("what a reader can still come to stays", () => {
  it("words the browser's search opens, and words a shown link opens, a note of any name among them", async () => {
    expect(await read('<p>A</p><div hidden="until-found"><p>B</p></div>')).toEqual({ text: ["A", "B"], notes: [], said: [] });
    expect(await read(`<p>T${cite("sn1")}, <a href="#more">More</a></p><aside id="sn1" hidden>The note.</aside><div id="more" style="display:none"><p>Words</p></div><p hidden>Old</p>`))
      .toEqual({ text: ["T1, More", "The note.", "Words"], notes: [], said: [LEFT_OUT] });
  });
  it("words a link opens by an encoded address, with nothing said about a comment beside them", async () => {
    for (const goal of ["caf%C3%A9", "café"])
      expect(await read(`<p><a href="#${goal}">More</a>, <a href="#50%">50</a></p><div hidden><!-- panel --><p id="café">Words</p></div>`), goal)
        .toEqual({ text: ["More, 50", "Words"], notes: [], said: [] });
  });
  it("a formula whose picture is shown and cannot come (Wikipedia)", async () => {
    const formula = '<span style="display: none;"><math><mi>E</mi></math></span>';
    expect((await read(`<p>So ${formula}<img src="https://w.org/e.svg"></p><div hidden><p>Old ${formula}</p></div>`)).text).toEqual(["So E"]);
    expect(await read(`<p>Solve it.${formula}</p>`)).toEqual({ text: ["Solve it."], notes: [], said: [LEFT_OUT] });
  });
  it("a page that is hidden whole until its script has run", async () => {
    expect(await read('<div style="display:none"><h1>Title</h1><p>Words</p></div>')).toEqual({ text: ["Title", "Words"], notes: [], said: [] });
    // What a browser shows only without scripts is no sign that the page shows anything.
    expect(await read('<body><noscript><p>Turn on JavaScript.</p></noscript><div style="display:none"><p>Words</p></div>'))
      .toEqual({ text: ["Turn on JavaScript.", "Words"], notes: [], said: [] });
  });
});

describe("an element without an id is never where a link leads", () => {
  const gone = '<p>Amount: <span hidden>$50</span>$25</p><div style="display:none"><p>Old draft</p></div>';

  it("beside a link to \"#\" or a marker with no address", async () => {
    for (const before of ['<a href="#">Home</a>', '<a href="#" data-footnote-id="">Home</a>', '<span class="footnote-ref">1</span>']) {
      const got = await read(`<p>T${before}</p>${gone}`);
      expect(got.text.slice(1), before).toEqual(["Amount: $25"]);
      expect(got.said, before).toEqual([LEFT_OUT]);
    }
    expect(await read('<p><a href="#">Up</a></p><div id="" hidden>Old</div><ul hidden><li>Item</li></ul>'))
      .toEqual({ text: ["Up"], notes: [], said: [LEFT_OUT] });
  });

  it("so an empty id takes no marker from its note, on a page that hides nothing too", async () => {
    expect(await read(`<h2 id="">Title</h2><p>T<sup class="footnote-ref">1</sup></p>${list('<li id="fn1">The note.</li>')}`)).toEqual({ text: ["Title", "T*"], notes: ["The note."], said: [] });
  });

  it("so a hidden list of notes brings the cited ones only", async () => {
    const notes = `<div hidden>${list('<li id="note1">The note.</li>', '<li id="note2">Not cited.</li>', "<li>No id.</li>")}</div>`;
    expect((await read(`<p>T<sup class="footnote-ref">1</sup></p>${notes}`)).notes).toEqual(["The note."]);
    expect(await read(`<p><a href="#">Up</a></p>${notes}`)).toEqual({ text: ["Up"], notes: [], said: [LEFT_OUT] });
  });
});

describe("a note that is hidden until the reader asks for it, and is cited", () => {
  const li = '<li id="fn1">The note.</li>';
  it("arrives, whatever is hidden: the list, one item, a box round both or the words in the item", async () => {
    for (const [what, notes] of Object.entries({
      list: `<section class="footnotes" hidden><h2>Notes</h2><ol>${li}<li id="fn2">Not cited.</li></ol></section>`,
      item: list('<li id="fn1" style="display:none">The note.</li>'),
      box: `<div style="display:none"><p>Other words</p>${list(li)}</div>`,
      words: list('<li id="fn1"><div hidden>The note.</div></li>'),
    })) {
      const got = await read(`<p>Text${cite("fn1")}</p>${notes}`);
      expect(got.text, what).toEqual(["Text*"]);
      expect(got.notes, what).toEqual(["The note."]);
    }
  });

  it("arrives when it is known by its number, or by the name its marker declares", async () => {
    for (const marker of ['<sup class="footnote-ref">1</sup>', '<sup data-footnote-id="note1"></sup>', cite("fn1")])
      expect(await read(`<h2 id="step1">Text</h2><p><a href="#step1">Up</a>${marker}</p><div hidden>${list('<li id="note1">The note.</li>')}</div>`), marker).toEqual({ text: ["Text", "Up*"], notes: ["The note."], said: [] });
  });

  it("arrives with its marker when it stands in the marker, and as words when it is in no list", async () => {
    expect((await read('<p>Text<span class="footnote-ref"><span hidden>The note.</span></span></p>')).notes).toEqual(["The note."]);
    expect((await read(`<p>Text${cite("fn1")}</p><div hidden><p>Other</p><aside id="fn1">The note.</aside></div>`)).text).toEqual(["Text1", "The note."]);
    expect((await read('<p>Text<sup>1</sup></p><div id="footnote_box" style="display:none"><p>1 The note.</p></div>')).text).toEqual(["Text1", "1 The note."]);
  });
});

describe("a link to words whose name looks like a note's", () => {
  it("does not cite the note that has the same number", async () => {
    for (const link of ['<a href="#fn1">1</a>', '<sup><a href="#fn1">1</a></sup>', '<a class="footnote-ref" href="#fn1">1</a>'])
      expect((await read(`<h2 id="fn1">Heading</h2><p>See ${link}</p>${list('<li id="note1">Another.</li>')}`)).text, link).toEqual(["Heading", "See 1"]);
  });
  it("still cites it when the name is inside that note, on the marker, or nowhere", async () => {
    for (const [marker, item] of [
      [cite("fn1"), '<li id="note1"><p id="fn1">Another.</p></li>'],
      ['<sup id="fn1"><a href="#fn1">1</a></sup>', '<li id="note1">Another.</li>'],
      [cite("fn1"), '<li id="note1">Another.</li>'],
    ])
      expect((await read(`<p>See ${marker}</p>${list(item)}`)).text, marker + item).toEqual(["See *"]);
  });
});
