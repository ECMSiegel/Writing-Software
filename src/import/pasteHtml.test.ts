import { describe, expect, it } from "vitest";
import "./docxTestKit";
import { findNotes, needsNormalising, normalisePastedHtml } from "./pasteHtml";
import { pasteSamples, sampleById } from "./pasteSamples";

/*
 * The parser stand-in of docxTestKit only reads. What `normalisePastedHtml` needs to change a document is added here,
 * so the rules can be tried without a browser; tests/paste-footnotes.spec.ts runs them on the two real parsers.
 */
type Fake = { nodeType: number; tagName: string; parentNode: Fake | null; childNodes: Fake[]; children: Fake[]; attributes: { name: string; value: string }[]; textContent: string };
const bodyOf = (html: string) => new DOMParser().parseFromString(html, "text/html").body;
const proto = Object.getPrototypeOf(bodyOf("<p>x</p>")) as object;
const put = (at: Fake, nodes: Fake[], over: number) => {
  for (const node of nodes) node.parentNode?.childNodes.splice(node.parentNode.childNodes.indexOf(node), 1);
  const parent = at.parentNode!;
  parent.childNodes.splice(parent.childNodes.indexOf(at), over, ...nodes);
  for (const node of nodes) node.parentNode = parent;
};
const draw = (node: Fake): string => {
  if (node.nodeType === 3) return node.textContent;
  const tag = node.tagName.toLowerCase();
  const attrs = node.attributes.map((a) => ` ${a.name}="${a.value.replace(/"/g, "&quot;")}"`).join("");
  return `<${tag}${attrs}>${/^(br|hr|img|meta)$/.test(tag) ? "" : `${node.childNodes.map(draw).join("")}</${tag}>`}`;
};
const getter = (get: (this: Fake) => unknown) => ({ get, configurable: true });
Object.defineProperties(proto, {
  previousSibling: getter(function () {
    const all = this.parentNode!.childNodes;
    return all[all.indexOf(this) - 1] ?? null;
  }),
  closest: { value(this: Fake, selector: string) {
    if (selector !== "[data-asset-id]") throw new Error(`The stand-in cannot match "${selector}"`);
    for (let up: Fake | null = this; up; up = up.parentNode) if (up.attributes.some((a) => a.name === "data-asset-id")) return up;
    return null;
  } },
  ownerDocument: getter(function () {
    let up = this;
    while (up.parentNode) up = up.parentNode;
    return up;
  }),
  innerHTML: getter(function () { return this.childNodes.map(draw).join(""); }),
  createElement: { value(this: Fake, tag: string) { return new (proto.constructor as new (...a: unknown[]) => Fake)(1, tag, tag); } },
  before: { value(this: Fake, ...nodes: Fake[]) { put(this, nodes, 0); } },
  replaceWith: { value(this: Fake, ...nodes: Fake[]) { put(this, nodes, 1); this.parentNode = null; } },
  append: { value(this: Fake, ...nodes: Fake[]) {
    for (const node of nodes) {
      node.parentNode?.childNodes.splice(node.parentNode.childNodes.indexOf(node), 1);
      node.parentNode = this;
      this.childNodes.push(node);
    }
  } },
});

// The stand-in leaves entities as they are written: a `&quot;` in a style would be cut in two at its semicolon.
const html = (id: string) => sampleById(id).html.replace(/&nbsp;/g, "\u00a0").replace(/&quot;/g, "'").replace(/<\/?o:p>/g, "");
/** The body that comes out, with the notes' own ids written as 1, 2 and so on. */
const ready = (source: string) => {
  const { html, notes, report } = normalisePastedHtml(source);
  let body = html.replace(/^.*<body>|<\/body>.*$/gs, "");
  notes.forEach((note, i) => { body = body.replace(note.id, String(i + 1)); });
  return { body, notes: notes.map((note) => note.text), report };
};
const found = (source: string) => {
  const { pairs, unmatched } = findNotes(bodyOf(source));
  return { notes: pairs.map((pair) => pair.text), unmatched: unmatched.map((a) => a.textContent) };
};
const textOf = (source: string) => bodyOf(source).textContent!.replace(/\s+/g, " ").trim();
const web = (note: string, tag = "li") =>
  `<p>Words<sup><a href="#fn1" id="fnref1">1</a></sup> on.</p><${tag} id="fn1">${note} <a href="#fnref1">↩</a></${tag}>`;

describe("what counts as a note", () => {
  it.each([
    ["word-footnote", "First footnote text from Word."],
    ["docs-footnote", "Footnote text from Google Docs."],
    ["web-wikipedia", "Wikipedia reference note text."],
  ])("%s: the marker, the body and the link back are one note", (id, words) => {
    expect(found(html(id))).toEqual({ notes: [words], unmatched: [] });
  });

  it("a marker without its note is unmatched; an ordinary link is neither", () => {
    expect(found(html("word-marker-only"))).toEqual({ notes: [], unmatched: ["[1]"] });
    expect(found(html("web-fnord"))).toEqual({ notes: [], unmatched: [] });
    expect(found(html("word-comment"))).toEqual({ notes: [], unmatched: [] });
  });

  it.each([
    ["no link back", '<p>a<a href="#fn1" id="fnref1">1</a></p><p id="fn1">Note</p>'],
    ["a link back to another marker", '<p>a<a href="#fn1" id="fnref1">1</a></p><p id="fn1">Note <a href="#fnref2">up</a></p>'],
    ["no words", '<p>a<a href="#fn1" id="fnref1">1</a></p><p id="fn1">1. <a href="#fnref1">up</a></p>'],
    ["a body that holds the marker itself", '<div id="fn1"><p>a<a href="#fn1" id="fnref1">1</a></p><p><a href="#fnref1">up</a></p></div>'],
  ])("%s: not a note", (_, source) => {
    expect(found(source)).toEqual({ notes: [], unmatched: ["1"] });
  });

  it.each(["fnord", "fn1a", "ftn1", "_ftnref1", "cite_ref-1"])("#%s is no note's address", (to) => {
    const source = `<p>a<a href="#${to}" id="fnref1">1</a></p><p id="${to}">Note <a href="#fnref1">up</a></p>`;
    expect(found(source)).toEqual({ notes: [], unmatched: [] });
  });

  it.each([
    ["_edn2", "_ednref2"], ["fn3", "fnref3"], ["fn:4", "fnref:4"], ["cite_note-Smith-2", "cite_ref-Smith_2-0"],
  ])("#%s is one, with its address in `name` or in `id`", (to, back) => {
    for (const at of ["name", "id"])
      expect(found(`<p>a<a href="#${to}" ${at}="${back}">1</a></p><p><a href="#${back}" ${at}="${to}">1</a> Note</p>`)).toEqual({ notes: ["Note"], unmatched: [] });
  });

  it("two markers of one note, each with its link back, are two notes with the same words", () => {
    const source =
      '<p>a<sup id="cite_ref-x_1-0"><a href="#cite_note-x-1">[1]</a></sup> b<sup id="cite_ref-x_1-1"><a href="#cite_note-x-1">[1]</a></sup></p>' +
      '<ol><li id="cite_note-x-1">^ <a href="#cite_ref-x_1-0">a</a> <a href="#cite_ref-x_1-1">b</a> <a href="#cite_ref-x_1-2">c</a> Note</li></ol>';
    expect(found(source)).toEqual({ notes: ["Note", "Note"], unmatched: [] });
  });

  it("a Word note of two paragraphs is one note, both kept apart", () => {
    const two = html("word-footnote").replace("</p></div></div>", '</p><p class="MsoFootnoteText">Its second\nparagraph.</p></div></div>');
    expect(found(two).notes).toEqual(["First footnote text from Word.\n\nIts second paragraph."]);
  });

  it("takes a label off, and no number that is the note's own", () => {
    expect(found(web("1. Label", "p")).notes).toEqual(["Label"]);
    expect(found(web("[1] Label", "p")).notes).toEqual(["Label"]);
    expect(found(web("1984 was a year.", "p")).notes).toEqual(["1984 was a year."]);
    expect(found(web("1.5 million", "p")).notes).toEqual(["1.5 million"]);
    expect(found(web("1 Corinthians 13")).notes).toEqual(["1 Corinthians 13"]);
    expect(found(html("word-footnote").replace(" First footnote", " 1 Corinthians")).notes).toEqual(["1 Corinthians text from Word."]);
    const shared = '<p><a id="fnref1" href="#fn1">1</a> and <a id="fnref2" href="#fn1">2</a></p><p id="fn1">1 Corinthians 13<a href="#fnref1">↑</a><a href="#fnref2">↑</a></p>';
    expect(found(shared).notes).toEqual(["1 Corinthians 13", "1 Corinthians 13"]);
  });

  it("a note keeps every word of its own, and only its words", () => {
    const more = '<p>Hi<a id="r" href="#fn1">1</a></p><p id="fn1">Note <a href="#fnref2">Extra words</a><script>stuff()</script><a href="#r">↑</a></p>';
    expect(found(more).notes).toEqual(["Note Extra words"]);
  });

  it("two notes never get each other's words", () => {
    const markers = '<p>Hi<a id="fnref1" href="#fn1">1</a><a id="fnref2" href="#fn2">2</a></p>';
    const inline = ready(`${markers}<p><span id="fn1">ONE<a href="#fnref1">↑</a></span> and <span id="fn2">TWO<a href="#fnref2">↑</a></span></p>`);
    expect(inline.notes).toEqual(["ONE", "TWO"]);
    expect(inline.body).toBe('<p>Hi<sup data-footnote-id="1"></sup><sup data-footnote-id="2"></sup></p><p> and </p>');
    // One paragraph for both: which words are whose is not written, so they stay in the text.
    const anchors = `<p><a name="fn1" href="#fnref1">1</a> Note one.<br><a name="fn2" href="#fnref2">2</a> Note two.</p>`;
    expect(found(markers + anchors)).toEqual({ notes: [], unmatched: ["1", "2"] });
    expect(found(markers.replace(/<a id="fnref2".*?<\/a>/, "") + anchors)).toEqual({ notes: [], unmatched: ["1"] });
  });

  it("an anchor in a box of the article, and a link back outside the note, make no note", () => {
    expect(found('<div>a<a href="#fn1" id="fnref1">1</a></div><div>The article goes on.<br><a name="fn1" href="#fnref1">1</a> Note.<br>And on.</div>').notes).toEqual([]);
    expect(found('<p><a href="#fn1" id="r">Read details</a></p><p><span id="fn1">ABC</span> More <a href="#r">Return to the article</a></p>').notes).toEqual([]);
  });

  it("a page's contents with a link back under each part are no notes", () => {
    const page = '<ul><li><a href="#fn1" id="toc1">fn1: Opens the door</a></li></ul><div id="fn1"><h3>fn1</h3><p>What it does.</p><a href="#toc1">Back to top</a></div>';
    expect(found(page)).toEqual({ notes: [], unmatched: [] });
  });

  it("a marker inside another note: its own note stays in the text and is counted", () => {
    const source =
      '<p>Main<sup id="cite_ref-a_1-0"><a href="#cite_note-a-1">[a]</a></sup></p>' +
      '<ol><li id="cite_note-a-1"><a href="#cite_ref-a_1-0">^</a> See<sup id="cite_ref-b_2-0"><a href="#cite_note-b-2">[2]</a></sup>.</li></ol>' +
      '<ol><li id="cite_note-b-2"><a href="#cite_ref-b_2-0">^</a> Smith 1984.</li></ol>';
    const { body, notes, report } = ready(source);
    expect(notes).toEqual(["See[2]."]);
    expect(body).toBe('<p>Main<sup data-footnote-id="1"></sup></p><ol><li id="cite_note-b-2"><a href="#cite_ref-b_2-0">^</a> Smith 1984.</li></ol>');
    expect(report.footnotes).toBe(1);
  });
});

describe("what the editor is given", () => {
  it("a marker of its own for each note; the notes and their emptied boxes are gone", () => {
    const word = ready(html("word-footnote"));
    expect(word.body).toBe('<p class="MsoNormal"><span lang="EN-US">First paragraph with a footnote.<sup data-footnote-id="1"></sup></span></p>');
    expect(word.notes).toEqual(["First footnote text from Word."]);
    expect(ready(html("web-wikipedia")).body).toBe('<p>Encyclopedia claim supported by a citation.<sup data-footnote-id="1"></sup></p>');
    expect(ready(html("docs-footnote")).body).toMatch(/note\.<\/span><\/font><sup data-footnote-id="1"><\/sup><\/p><\/b>$/);
  });

  it("keeps what stands beside a marker or a note", () => {
    expect(ready('<p>a<sup>see <a href="#fn1" id="fnref1">1</a></sup></p><section><h2>Notes</h2><ol><li id="fn1">N <a href="#fnref1">up</a></li></ol></section>').body)
      .toBe('<p>a<sup>see <sup data-footnote-id="1"></sup></sup></p><section><h2>Notes</h2></section>');
  });

  it("finds a note whose address writes an accented letter as a code, and leaves a % that means nothing", () => {
    const wiki = (name: string, coded: string) =>
      `<p>Words<sup><a href="#cite_note-${coded}-1" id="cite_ref-${name}_1-0">1</a></sup></p>` +
      `<ol><li id="cite_note-${name}-1"><a href="#cite_ref-${coded}_1-0">\u2191</a> Coffee.</li></ol>`;
    expect(ready(wiki("Caf\u00e9", "Caf%C3%A9")).notes).toEqual(["Coffee."]);
    expect(ready(wiki("50%", "50%")).notes).toEqual(["Coffee."]);
  });

  it("answers at once when a long run of comments stands before the words", () => {
    const comments = "<!---->".repeat(28); // took seconds, and four times as long for each two more
    const from = performance.now();
    normalisePastedHtml(`<meta charset='utf-8'>${comments}<p style="color:red">words</p>`);
    expect(performance.now() - from).toBeLessThan(1000);
    // Cells copied without their table still get one, comments before them or not.
    expect(normalisePastedHtml("<!--a--->\n<!--b-->\n<tr><td style='color:red'>cell</td></tr>").html).toContain("<table>");
  });

  it("counts the marker alone and the pictures, and keeps their words", () => {
    for (const [id, footnotes, pictures] of [["web-fnord", 0, 0], ["word-marker-only", 1, 0], ["word-picture", 0, 1]] as const) {
      const made = ready(html(id));
      expect(textOf(made.body)).toBe(textOf(html(id)));
      expect(made.notes).toEqual([]);
      expect(made.report).toMatchObject({ footnotes, pictures, comments: 0, other: 0, refused: false });
    }
  });

  it("does not count a picture of ours, which comes along", () => {
    const own = `<figure data-asset-id="${"a".repeat(64)}"><img src="blob:x"></figure>`;
    expect(normalisePastedHtml(own).report.pictures).toBe(0);
    expect(normalisePastedHtml(`${own}<p><img src="x.png"></p>`).report.pictures).toBe(1);
  });

  it("writes the style sheet's rules onto the elements and takes the sheet away, so its spacing cannot come back", () => {
    const sheet =
      "<style>@font-face {font-family:Aptos;} @page S {size:8.5in 11in;} p.MsoNormal, li.MsoNormal " +
      '{margin:0in; margin-bottom:8pt; line-height:107%; font-size:11.0pt; font-family:"Aptos",sans-serif; mso-style-unhide:no;} ' +
      ".Loud {color:#FF0000} @list l0:level1 {mso-level-text:o;}</style>";
    const made = normalisePastedHtml(`<html><head>${sheet}</head><body><p class="MsoNormal">sheet <span class="Loud" style="font-size:12pt">words</span></p></body></html>`).html;
    expect(made).not.toContain("<style>");
    expect(made).not.toMatch(/margin|line-height|mso-/);
    expect(made).toContain('<span style="font-family:&quot;Aptos&quot;,sans-serif;font-size:11pt">sheet </span>');
    expect(made).toMatch(/font-size:12pt;color: light-dark\([^)]*\)" data-colour="red">words</);
  });

  it("reads WebKit's about:blank#x as the #x it was", () => {
    const from = html("word-footnote").replace(/href="#/g, 'href="about:blank#');
    expect(needsNormalising(from)).toBe(true);
    expect(ready(from).notes).toEqual(["First footnote text from Word."]);
    expect(ready('<a href="about:blank#fnord">x</a>').body).toBe('<a href="#fnord">x</a>');
    const words = '<p>Set href="about:blank#abc" here</p>';
    expect(ready(words).body).toBe(words);
  });

  it("is asked for only when there is something to do", () => {
    for (const id of ["word-footnote", "docs-footnote", "docs-list", "web-wikipedia"])
      expect(needsNormalising(html(id)), id).toBe(true);
    for (const id of ["web-plain", "web-fnord"]) expect(needsNormalising(html(id)), id).toBe(false);
    for (const source of ['<p style="color:red">a</p>', '<font color="red">a</font>', '<p align="center">a</p>', "<p>x<sup>2</sup></p>", "<p>x<sub>2</sub></p>", '<p class="MsoNormal">a</p>', "<style>p{}</style><p>a</p>"])
      expect(needsNormalising(source), source).toBe(true);
    expect(needsNormalising(`<div data-pm-slice="1 1 []">${html("word-footnote")}</div>`)).toBe(false);
  });
});

describe("a numbered list that jumps or counts down", () => {
  it("is written as lists side by side, each from its own number: the editor only counts up", () => {
    const jumps = '<ol start="3"><li>A</li><li value="9">B</li><li>C</li></ol>';
    expect(needsNormalising(jumps)).toBe(true);
    expect(needsNormalising('<ol reversed=""><li>A</li></ol>')).toBe(true);
    expect(ready(jumps).body).toBe('<ol start="3"><li>A</li></ol><ol start="9"><li value="9">B</li><li>C</li></ol>');
  });
});

describe("Word's lists", () => {
  /** Lists only: `ol(1: …)` with its first number, `ul(…)`, each item's words and what is nested in it. */
  const shape = (source: string) => {
    const read = (el: Element): string =>
      Array.from(el.children, (child) => {
        if (child.tagName === "LI") return read(child);
        if (child.tagName !== "OL" && child.tagName !== "UL") return child.textContent!.replace(/\s+/g, " ").trim();
        return `${child.tagName.toLowerCase()}(${child.getAttribute("start") ? `${child.getAttribute("start")}: ` : ""}${read(child)})`;
      }).join(" | ");
    return read(bodyOf(normalisePastedHtml(source).html));
  };
  const line = (label: string, words: string, level = 1, list = "l0", lfo = 1) =>
    `<p class="MsoListParagraph" style="margin-left:.5in;text-indent:-.25in;text-align:center;mso-list:${list} level${level} lfo${lfo}"><span style="mso-list:Ignore">${label}<span>\u00a0 </span></span>${words}</p>`;

  it("word-list: numbers and bullets, nested, without their written labels", () => {
    expect(shape(html("word-list"))).toBe(
      "ol(1: First numbered item | Second numbered item | ol(1: Nested numbered item)) | ul(First bulleted item | ul(Nested bulleted item))",
    );
  });

  it("starts at the number that is written", () => {
    for (const [label, start] of [["3.", 3], ["(12)", 12], ["1.4.", 4], ["c)", 3], ["bb.", 28], ["iv.", 4], ["xl.", 40], ["First:", 1]] as const)
      expect(shape(line(label, "x")), label).toBe(`ol(${start}: x)`);
    for (const label of ["·", "o", "§", "Ø", "v", "-"]) expect(shape(line(label, "x")), label).toBe("ul(x)");
  });

  it("a paragraph between, another list or a restart ends the list", () => {
    expect(shape(line("1.", "a") + "<p>text</p>" + line("2.", "b"))).toBe("ol(1: a) | text | ol(2: b)");
    expect(shape(line("1.", "a") + line("1.", "b", 1, "l0", 2) + line("1.", "c", 1, "l3", 2))).toBe("ol(1: a) | ol(1: b) | ol(1: c)");
  });

  it("another list one level down is a list of its own there", () => {
    const inner = line("1.", "b", 2, "l1") + line("2.", "c", 2, "l1") + line("1.", "d", 2, "l2", 2) + line("2.", "e", 2, "l2", 2);
    expect(shape(line("1.", "a") + inner)).toBe("ol(1: a | ol(1: b | c) | ol(1: d | e))");
  });

  it("words between two lines stay between them", () => {
    expect(ready(`${line("1.", "a")}MIDDLE${line("2.", "b")}`).body).toMatch(/^<ol start="1">.*a<\/p><\/li><\/ol>MIDDLE<ol start="2">.*b/);
    expect(shape(`${line("1.", "a")}\n<!-- Word -->\n${line("2.", "b")}`)).toBe("ol(1: a | b)");
  });

  it("a line deeper than Word's nine levels stays: a section nested some thirty deep cannot be saved", () => {
    const deep = Array.from({ length: 30 }, (_, i) => line("1.", "x", i + 1)).join("");
    expect(shape(deep).match(/ol\(/g)).toHaveLength(9);
    expect(normalisePastedHtml(deep).html.match(/(?<!<li>)<p class="MsoListParagraph"/g)).toHaveLength(21);
  });

  it("a very long label does not hold the paste up", () => {
    const start = performance.now();
    expect(shape(line(`${"a".repeat(100_000)}.1.`, "x"))).toMatch(/^[ou]l/);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it("the list has the indent, its line keeps the rest", () => {
    expect(ready(line("1.", "a")).body).toBe('<ol start="1"><li><p class="MsoListParagraph" style="text-align:center">a</p></li></ol>');
  });

  it("a paragraph with no written label, and a numbered heading, stay", () => {
    const source = '<p style="mso-list:l0 level1 lfo1">a</p><h1 style="mso-list:l0 level1 lfo1"><span style="mso-list:Ignore">1. </span>b</h1>';
    expect(ready(source).body).toBe("<p>a</p><h1><span>1. </span>b</h1>");
  });

  it("a note in a list line comes too", () => {
    const { body, notes } = ready(line("1.", 'a<a href="#_ftn1" name="_ftnref1">[1]</a>') + '<div id="ftn1"><p><a href="#_ftnref1" name="_ftn1">[1]</a> Note</p></div>');
    expect(body).toBe('<ol start="1"><li><p class="MsoListParagraph" style="text-align:center">a<sup data-footnote-id="1"></sup></p></li></ol>');
    expect(notes).toEqual(["Note"]);
  });
});

describe("the look of what was copied", () => {
  const body = (source: string) => ready(source).body;
  /** The words of each span that says a look, with that look. */
  const runs = (source: string) =>
    Array.from(bodyOf(normalisePastedHtml(source).html).querySelectorAll("span[style]"), (span) => ({
      words: span.textContent!.replace(/\s+/g, " "),
      look: (span.getAttribute("style") ?? "").replace(/(?:background-)?color: light-dark\([^)]*\);?/g, "").replace(/;$/, ""),
      ...(span.getAttribute("data-colour") ? { colour: span.getAttribute("data-colour") } : {}),
      ...(span.getAttribute("data-highlight") ? { highlight: span.getAttribute("data-highlight") } : {}),
    }));

  it("word-styled: a red Arial 11pt run, a highlight, a centred line; no margins, line heights or indents", () => {
    expect(runs(html("word-styled"))).toEqual([
      { words: "red Arial 11pt", look: "font-family:Arial,sans-serif;font-size:11pt", colour: "red" },
      { words: "highlighted", look: "", highlight: "yellow" },
    ]);
    const made = body(html("word-styled"));
    expect(made).toContain('<p class="MsoNormal" align="center" style="text-align:center">');
    expect(made).toMatch(/<b><span lang="EN-US">Bold<\/span><\/b>.*<i>italic<\/i>, <u>underline<\/u>, <s>strike<\/s>/s);
    expect(made).not.toMatch(/margin|line-height|text-indent|mso-/);
    // A heading takes the project's own font and size.
    expect(made).toContain('<h1><span lang="EN-US">Styled Heading');
  });

  it("docs-styled: red, highlight, its font and size, centred; black and its line height are nothing", () => {
    const made = body(html("docs-styled"));
    expect(made).not.toMatch(/line-height|margin|vertical-align|#000000|transparent/);
    const all = runs(html("docs-styled"));
    const plain = "font-family:Arial,sans-serif;font-size:11pt";
    expect(all.find((run) => run.words === "Bold")).toEqual({ words: "Bold", look: plain });
    expect(all.find((run) => run.words === "red")).toEqual({ words: "red", look: plain, colour: "red" });
    expect(all.find((run) => run.words === "highlighted")).toEqual({ words: "highlighted", look: plain, highlight: "yellow" });
    expect(all.filter((run) => run.words === "Docs Heading")).toEqual([]);
    // What the editor reads from the element itself stays: bold, italic, underline.
    for (const rule of ["font-weight:700", "font-style:italic", "text-decoration:underline"]) expect(made).toContain(rule);
    expect(made).toContain('style="text-align:center"');
  });

  it("word-raised: raised and lowered words are sup and sub, and no empty look is left", () => {
    const made = body(html("word-raised"));
    expect(made).toContain("x<sup>2</sup>, water H<sub>2</sub>O");
    expect(made).toContain('<sup><span style="font-size:11pt">raised</span></sup>');
    expect(made).not.toMatch(/vertical-align|style=""/);
    expect(body('<p><span class="MsoSuperscript">th</span><span style="vertical-align:sub">2</span></p>')).toBe(
      '<p><span class="MsoSuperscript"><sup>th</sup></span><span><sub>2</sub></span></p>',
    );
  });

  it("an inner run keeps the rest of the look round it, and overrides what it says itself", () => {
    const source =
      '<p style="font-family:Arial;font-size:20px;color:#ff0000"><span style="color:#000000">black <span style="color:#0000ff;font-weight:700">blue</span></span> red</p>';
    expect(runs(source)).toEqual([
      { words: "black ", look: "font-family:Arial;font-size:15pt" },
      { words: "blue", look: "font-family:Arial;font-size:15pt", colour: "blue" },
      { words: " red", look: "font-family:Arial;font-size:15pt", colour: "red" },
    ]);
  });

  it("a font tag and a cell say their look too; a cell's or a page's background highlights nothing", () => {
    const source =
      '<table><tbody><tr><td style="color:#ff0000;background:#ffff00">one</td><td><font color="red" face="Georgia" size="5">two</font></td></tr></tbody></table>';
    expect(runs(source)).toEqual([
      { words: "one", look: "", colour: "red" },
      { words: "two", look: "font-family:Georgia;font-size:18pt", colour: "red" },
    ]);
    const dark = '<div style="background-color:rgb(30,41,59)"><span style="background-color:rgb(30,41,59)">a</span></div>';
    expect(runs(dark)).toEqual([]);
    expect(runs('<p><span style="background:#ff0000 none">a<span style="background:white">b</span><span style="background:transparent">c</span></span></p>')).toEqual([
      { words: "a", look: "", highlight: "red" },
      { words: "c", look: "", highlight: "red" },
    ]);
  });

  it("a size in a unit that is no point or pixel is left to the document", () => {
    expect(runs('<p><span style="font-size:120%">a</span><span style="font-size:medium">b</span><span style="font-size:1.5em">c</span></p>')).toEqual([]);
  });

  it("keeps a list's letters and the spaces that are meant", () => {
    expect(body('<ol style="list-style-type:lower-alpha;margin:0"><li style="white-space:pre-wrap;color:black">a  b</li></ol>')).toBe(
      '<ol style="list-style-type:lower-alpha"><li style="white-space:pre-wrap">a  b</li></ol>',
    );
    expect(body('<p style="white-space:normal">a</p>')).toBe("<p>a</p>");
  });

  it("in a link no colour or underline is kept; the address and words are", () => {
    const made = body('<p><a href="#fnord" style="color:#ff0000;text-decoration:underline"><u><font color="red">fnord</font></u></a></p>');
    expect(made).toBe('<p><a href="#fnord"><font color="red">fnord</font></a></p>');
  });

  it("an alignment moves onto the paragraphs, and a table's own is where it stands", () => {
    expect(body('<div align="center"><p>a</p></div>')).toBe('<div align="center" style="text-align:center"><p style="text-align:center">a</p></div>');
    expect(body('<table align="left"><tbody><tr><td><p>a</p></td></tr></tbody></table>')).not.toContain("text-align");
    expect(body('<p style="text-align:start">a</p>')).toBe("<p>a</p>");
  });

  it("a swatch of a page of ours stays, in light and in dark appearance", () => {
    expect(runs('<p><span style="color: light-dark(rgb(122, 92, 0), rgb(236, 201, 75)); background-color: light-dark(#ffc9e2, #70234a)">a</span></p>')).toEqual([
      { words: "a", look: "", colour: "yellow", highlight: "pink" },
    ]);
  });

  it("the style sheet: its rules for print or a dark screen are no rules here, a list line's own level wins, and a broken one holds nothing up", () => {
    const sheet = (css: string, rest: string) => `<html><head><style>${css}</style></head><body>${rest}</body></html>`;
    expect(runs(sheet("@media print { p { color: red } } @media (x) { p { color: #00f } b { color: #00f } } p { font-size: 11pt }", "<p>a</p>"))).toEqual([{ words: "a", look: "font-size:11pt" }]);
    const line = (level: number) => `<p class="L" style="mso-list:l7 level${level} lfo1"><span style="mso-list:Ignore">·</span>x</p>`;
    expect(normalisePastedHtml(sheet(".L {mso-list:l7 level1 lfo1}", line(1) + line(2))).html).toMatch(/<ul><li><p class="L">x<\/p><ul><li>/);
    const start = performance.now();
    normalisePastedHtml(sheet("a ".repeat(100_000), "<p>a</p>"));
    normalisePastedHtml(sheet("@media x {".repeat(20_000), "<p>a</p>"));
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it("a page's own tint, a picture's name and a faint colour highlight nothing", () => {
    for (const behind of ["rgb(251, 240, 217)", "rgb(0, 43, 54)", "url(red.png)", "rgba(255, 0, 0, .05)"]) expect(runs(`<p><span style="background:${behind}">a</span></p>`), behind).toEqual([]);
  });

  it("no font called `initial`, and a relative size is left to the document", () => {
    expect(runs('<p><span style="font-family:initial">a</span><span style="font-family:var(--x)">b</span><font size="+1">c</font></p>')).toEqual([]);
  });

  it("bold that is taken off says it as the editor reads it", () => {
    expect(body('<p><b>a<span style="font-weight:normal">b</span></b></p>')).toBe('<p><b>a<font style="font-weight:400">b</font></b></p>');
    expect(body('<b style="font-weight:400"><p>a</p></b>')).toBe('<b style="font-weight:normal"><p>a</p></b>');
  });

  it("cells copied with no table round them stay cells", () => {
    for (const before of ["", '<meta charset="utf-8"><!--StartFragment-->']) expect(body(`${before}<td style="color:red">left</td><td>right</td>`)).toMatch(/^<table>(?:<meta[^>]*>)?<td><span[^>]*>left<\/span><\/td><td>right<\/td><\/table>$/);
  });

  it("web-fnord: both links come through every rewrite unchanged", () => {
    expect(body(html("web-fnord"))).toBe(html("web-fnord"));
  });

  it("every sample keeps every word but those the notice counts", () => {
    // A list's numbers and bullets are the list's now; a comment goes with its mark.
    const gone: Record<string, [string, string][]> = {
      "word-list": [["1.First", "First"], ["2.Second", "Second"], ["a.Nested", "Nested"], ["·First", "First"], ["oNested", "Nested"]],
      "word-comment": [["[AB1]commented", "commented"], ["[AB1]ReviewcommentfromWord.", ""]],
    };
    const letters = (source: string) => textOf(source).replace(/\s/g, "");
    for (const sample of pasteSamples.filter((s) => s.html && !["word-footnote", "docs-footnote", "web-wikipedia"].includes(s.id))) {
      let want = letters(html(sample.id));
      for (const [bit, kept] of gone[sample.id] ?? []) want = want.replace(bit, kept);
      expect(letters(body(html(sample.id))), sample.id).toBe(want);
    }
  });
});

describe("Word's comments", () => {
  const anchor = (n: number) => `<span class="MsoCommentReference"><a class="msocomanchor" href="#_msocom_${n}" name="_msoanchor_${n}">[A${n}]</a></span>`;
  const comment = (n: number) => `<div style="mso-element:comment" id="_com_${n}"><p><a name="_msocom_${n}" href="#_msoanchor_${n}">[A${n}]</a> Comment ${n}.</p></div>`;
  const list = (...comments: string[]) => `<div style="mso-element:comment-list"><hr>${comments.join("")}</div>`;

  it("word-comment: the mark and its comment go, and are counted", () => {
    const made = ready(html("word-comment"));
    expect(textOf(made.body)).toBe("Paragraph with a commented phrase.");
    expect(made.report).toMatchObject({ comments: 1, other: 0 });
  });

  it("a mark without its comment, and a comment without its mark, stay and are counted as other things", () => {
    const lone = ready(`<p>a${anchor(1)}b</p>`);
    expect(textOf(lone.body)).toBe("a[A1]b");
    expect(lone.report).toMatchObject({ comments: 0, other: 1 });
    const orphan = ready(`<p>a</p>${list(comment(1))}`);
    expect(textOf(orphan.body)).toBe("a[A1] Comment 1.");
    expect(orphan.report).toMatchObject({ comments: 0, other: 1 });
  });

  it("of two comments with one mark, only the pair goes", () => {
    const made = ready(`<p>a${anchor(2)}b</p>${list(comment(1), comment(2))}`);
    expect(textOf(made.body)).toBe("ab[A1] Comment 1.");
    expect(made.report).toMatchObject({ comments: 1, other: 1 });
  });
});
