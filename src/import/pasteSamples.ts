export type PasteSample = {
  id: string;
  source: "word" | "docs" | "web" | "screenshot";
  made: "captured" | "hand-made";
  types: string[];
  html: string;
  text: string;
  files: { name: string; type: string; size: number }[];
};

/** The mark Word puts in the text for note 1, and again before the note itself. */
const wordNoteMark =
  '<span class="MsoFootnoteReference"><span lang="EN-US" style="mso-special-character:footnote"><!--[if !supportFootnotes]--><span class="MsoFootnoteReference"><span lang="EN-US" style="font-size:12.0pt;mso-fareast-font-family:Aptos;mso-ansi-language:EN-US">[1]</span></span><!--[endif]--></span></span>';

/** Google Docs writes every property on every run, the ones that change nothing too. */
const DOCS_RUN = {
  "font-size": "11pt",
  "font-family": "Arial,sans-serif",
  color: "#000000",
  "background-color": "transparent",
  "font-weight": "400",
  "font-style": "normal",
  "font-variant": "normal",
  "text-decoration": "none",
  "vertical-align": "baseline",
};
const docsCss = (own: Partial<typeof DOCS_RUN> = {}) =>
  Object.entries({ ...DOCS_RUN, ...own }).map(([name, value]) => `${name}:${value};`).join("") + "white-space:pre;";
const docsRun = (text: string, own?: Partial<typeof DOCS_RUN>) =>
  `<span style="${docsCss(own)}white-space:pre-wrap;">${text}</span>`;
const docsItem = (text: string, level: number, marker: string) =>
  `<li dir="ltr" style="list-style-type:${marker};${docsCss()}" aria-level="${level}">` +
  `<p dir="ltr" style="line-height:1.38;margin-top:0pt;margin-bottom:0pt;" role="presentation">${docsRun(text)}</p></li>`;
const DOCS_LIST = 'style="margin-top:0;margin-bottom:0;padding-inline-start:48px;"';

export const pasteSamples: readonly PasteSample[] = [
  {
    id: "word-footnote",
    source: "word",
    made: "hand-made",
    types: ["text/html", "text/plain", "text/rtf"],
    html:
      `<p class="MsoNormal"><span lang="EN-US">First paragraph with a footnote.<a style="mso-footnote-id:ftn1" href="#_ftn1" name="_ftnref1" title="">${wordNoteMark}</a><o:p></o:p></span></p>` +
      '<div style="mso-element:footnote-list"><!--[if !supportFootnotes]--><br clear="all"><hr align="left" size="1" width="33%"><!--[endif]-->' +
      `<div style="mso-element:footnote" id="ftn1"><p class="MsoFootnoteText"><a style="mso-footnote-id:ftn1" href="#_ftnref1" name="_ftn1" title="">${wordNoteMark}</a><span lang="EN-US"> First footnote text from Word.</span></p></div></div>`,
    text: "First paragraph with a footnote.[1]\n\n[1] First footnote text from Word.",
    files: [],
  },
  {
    id: "word-marker-only",
    source: "word",
    made: "hand-made",
    types: ["text/html", "text/plain"],
    html:
      `<p class="MsoNormal"><span lang="EN-US">Sentence with an uncopied note.<a style="mso-footnote-id:ftn1" href="#_ftn1" name="_ftnref1" title="">${wordNoteMark}</a><o:p></o:p></span></p>`,
    text: "Sentence with an uncopied note.[1]",
    files: [],
  },
  {
    id: "word-list",
    source: "word",
    made: "hand-made",
    types: ["text/html", "text/plain"],
    // Word leaves the number's wrappers out when it has no look of its own (the second line), so both shapes are here.
    html:
      '<p class="MsoListParagraphCxSpFirst" style="margin-left:.5in;mso-add-space:auto;text-indent:-.25in;mso-list:l0 level1 lfo1"><!--[if !supportLists]--><span lang="EN-US" style="mso-fareast-font-family:Aptos;mso-bidi-font-family:Aptos"><span style="mso-list:Ignore">1.<span style="font:7.0pt \'Times New Roman\'">&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; </span></span></span><!--[endif]--><span lang="EN-US">First numbered item<o:p></o:p></span></p>' +
      '<p class="MsoListParagraphCxSpMiddle" style="mso-list:l0 level1 lfo1;tab-stops:list .5in"><!--[if !supportLists]--><span style="mso-list:Ignore">2.<span style="font:7.0pt \'Times New Roman\'">&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; </span></span><!--[endif]-->Second numbered item<o:p></o:p></p>' +
      '<p class="MsoListParagraphCxSpMiddle" style="margin-left:1.0in;mso-add-space:auto;text-indent:-.25in;mso-list:l0 level2 lfo1"><!--[if !supportLists]--><span lang="EN-US" style="mso-fareast-font-family:Aptos;mso-bidi-font-family:Aptos"><span style="mso-list:Ignore">a.<span style="font:7.0pt \'Times New Roman\'">&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; </span></span></span><!--[endif]--><span lang="EN-US">Nested <b>numbered</b> item<o:p></o:p></span></p>' +
      '<p class="MsoListParagraphCxSpMiddle" style="margin-left:.5in;mso-add-space:auto;text-indent:-.25in;mso-list:l1 level1 lfo2"><!--[if !supportLists]--><span lang="EN-US" style="font-family:Symbol;mso-fareast-font-family:Symbol;mso-bidi-font-family:Symbol"><span style="mso-list:Ignore">·<span style="font:7.0pt \'Times New Roman\'">&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; </span></span></span><!--[endif]--><span lang="EN-US">First bulleted\nitem<o:p></o:p></span></p>' +
      '<p class="MsoListParagraphCxSpLast" style="margin-left:1.0in;mso-add-space:auto;text-indent:-.25in;mso-list:l1 level2 lfo2"><!--[if !supportLists]--><span lang="EN-US" style="font-family:&quot;Courier New&quot;;mso-fareast-font-family:&quot;Courier New&quot;"><span style="mso-list:Ignore">o<span style="font:7.0pt \'Times New Roman\'">&nbsp;&nbsp;&nbsp; </span></span></span><!--[endif]--><span lang="EN-US">Nested bulleted item<o:p></o:p></span></p>',
    text: "1.\tFirst numbered item\n2.\tSecond numbered item\na.\tNested numbered item\n·\tFirst bulleted item\no\tNested bulleted item",
    files: [],
  },
  {
    id: "word-raised",
    source: "word",
    made: "hand-made",
    types: ["text/html", "text/plain"],
    html:
      '<p class="MsoNormal" style="margin-bottom:8.0pt;line-height:107%"><span lang="EN-US">Quadratic x<sup>2</sup>, water H<sub>2</sub>O, and </span><span lang="EN-US" style="font-size:11.0pt;line-height:107%;mso-fareast-font-family:Aptos;vertical-align:super">raised</span><span lang="EN-US"> text.<o:p></o:p></span></p>',
    text: "Quadratic x2, water H2O, and raised text.",
    files: [],
  },
  {
    id: "word-styled",
    source: "word",
    made: "hand-made",
    types: ["text/html", "text/plain"],
    html:
      '<h1 style="margin-top:12.0pt;margin-right:0in;margin-bottom:4.0pt;margin-left:0in;line-height:107%"><span lang="EN-US" style="font-size:18.0pt;line-height:107%;font-family:Arial,sans-serif;mso-fareast-font-family:&quot;Times New Roman&quot;">Styled Heading<o:p></o:p></span></h1>' +
      '<p class="MsoNormal" style="margin-bottom:8.0pt;line-height:107%;text-indent:36.0pt"><b><span lang="EN-US">Bold</span></b><span lang="EN-US">, <i>italic</i>, <u>underline</u>, <s>strike</s>, </span><span lang="EN-US" style="font-size:11.0pt;line-height:107%;font-family:Arial,sans-serif;mso-fareast-font-family:Aptos;color:red">red Arial 11pt</span><span lang="EN-US">, and <span style="background:yellow;mso-highlight:yellow">highlighted</span>.<o:p></o:p></span></p>' +
      '<p class="MsoNormal" align="center" style="margin-bottom:8.0pt;text-align:center;line-height:107%"><span lang="EN-US">Centered\nparagraph.<o:p></o:p></span></p>',
    text: "Styled Heading\nBold, italic, underline, strike, red Arial 11pt, and highlighted.\nCentered paragraph.",
    files: [],
  },
  {
    id: "word-comment",
    source: "word",
    made: "hand-made",
    types: ["text/html", "text/plain"],
    html:
      '<p class="MsoNormal"><span lang="EN-US">Paragraph with a </span><span class="MsoCommentReference"><span lang="EN-US" style="font-size:8.0pt;line-height:107%"><!--[if !supportAnnotations]--><a style="mso-comment-reference:AB_1;mso-comment-date:20261222T1200" class="msocomanchor" href="#_msocom_1" name="_msoanchor_1">[AB1]</a><!--[endif]--></span></span><span lang="EN-US">commented phrase.<o:p></o:p></span></p>' +
      '<div style="mso-element:comment-list"><!--[if !supportAnnotations]--><hr class="msocomoff" align="left" size="1" width="33%"><!--[endif]-->' +
      '<div style="mso-element:comment" id="_com_1"><p class="MsoCommentText"><span class="MsoCommentReference"><span lang="EN-US" style="font-size:8.0pt"><a name="_msocom_1" href="#_msoanchor_1" class="msocomoff">[AB1]</a></span></span><span lang="EN-US"> Review comment from Word.<o:p></o:p></span></p></div></div>',
    text: "Paragraph with a [AB1]commented phrase.\n[AB1] Review comment from Word.",
    files: [],
  },
  {
    id: "word-picture",
    source: "word",
    made: "hand-made",
    types: ["text/html", "text/plain"],
    html:
      '<p class="MsoNormal"><span lang="EN-US">Paragraph with picture </span><span lang="EN-US" style="mso-no-proof:yes"><!--[if gte vml 1]><v:shape id="Picture_x0020_1" type="#_x0000_t75" style="width:90pt;height:60pt"><v:imagedata src="file:///tmp/word-picture.png" o:title="Sample picture"/></v:shape><![endif]--><!--[if !vml]--><img width="120" height="80" src="file:///tmp/word-picture.png" alt="Sample picture" v:shapes="Picture_x0020_1"><!--[endif]--></span><span lang="EN-US"> inside text.<o:p></o:p></span></p>',
    text: "Paragraph with picture  inside text.",
    files: [],
  },
  {
    id: "docs-footnote",
    source: "docs",
    made: "hand-made",
    types: ["text/html", "text/plain"],
    html:
      '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-00000000-7fff-0001-0000-000000000001">' +
      `<p dir="ltr" style="line-height:1.38;margin-top:0pt;margin-bottom:0pt;">${docsRun("Google Docs sentence with a note.")}<sup><a href="#ftnt1" id="ftnt_ref1">[1]</a></sup></p>` +
      `<div id="ftnt1"><p dir="ltr" style="line-height:1.38;margin-top:0pt;margin-bottom:0pt;"><a href="#ftnt_ref1">[1]</a>${docsRun(" Footnote text from Google Docs.", { "font-size": "10pt" })}</p></div>` +
      "</b>",
    text: "Google Docs sentence with a note.[1]\n\n[1] Footnote text from Google Docs.",
    files: [],
  },
  {
    id: "docs-list",
    source: "docs",
    made: "hand-made",
    types: ["text/html", "text/plain"],
    // Docs puts a nested list after its parent item, not inside it.
    html:
      `<meta charset="utf-8"><ol ${DOCS_LIST} id="docs-internal-guid-00000000-7fff-0002-0000-000000000002">` +
      docsItem("First Docs item", 1, "decimal") +
      `<ol ${DOCS_LIST}>${docsItem("Nested Docs item", 2, "lower-alpha")}</ol>` +
      docsItem("Second Docs item", 1, "decimal") +
      `</ol><ul ${DOCS_LIST}>` +
      docsItem("Bulleted Docs item", 1, "disc") +
      `<ul ${DOCS_LIST}>${docsItem("Nested bulleted Docs item", 2, "circle")}</ul>` +
      "</ul>",
    text: "1. First Docs item\n   a. Nested Docs item\n2. Second Docs item\n* Bulleted Docs item\n   * Nested bulleted Docs item",
    files: [],
  },
  {
    id: "docs-styled",
    source: "docs",
    made: "hand-made",
    types: ["text/html", "text/plain"],
    html:
      '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-00000000-7fff-0003-0000-000000000003">' +
      `<h1 dir="ltr" style="line-height:1.38;margin-top:20pt;margin-bottom:6pt;">${docsRun("Docs Heading", { "font-size": "20pt" })}</h1>` +
      '<p dir="ltr" style="line-height:1.38;margin-top:0pt;margin-bottom:0pt;">' +
      docsRun("Bold", { "font-weight": "700" }) +
      docsRun(" ") +
      docsRun("italic", { "font-style": "italic" }) +
      docsRun(" ") +
      docsRun("underline", { "text-decoration": "underline" }) +
      docsRun(" ") +
      docsRun("red", { color: "#ff0000" }) +
      docsRun(" ") +
      docsRun("highlighted", { "background-color": "#ffff00" }) +
      "</p>" +
      `<p dir="ltr" style="line-height:1.38;text-align:center;margin-top:0pt;margin-bottom:0pt;">${docsRun("Centered Docs line")}</p>` +
      "</b>",
    text: "Docs Heading\nBold italic underline red highlighted\nCentered Docs line",
    files: [],
  },
  {
    id: "web-wikipedia",
    source: "web",
    made: "hand-made",
    types: ["text/html", "text/plain"],
    html:
      '<p>Encyclopedia claim supported by a citation.<sup id="cite_ref-1" class="reference"><a href="#cite_note-1">[1]</a></sup></p>' +
      '<ol class="references"><li id="cite_note-1"><span class="mw-cite-backlink"><b><a href="#cite_ref-1">^</a></b></span> <span class="reference-text">Wikipedia reference note text.</span></li></ol>',
    text: "Encyclopedia claim supported by a citation.[1]\n1. ^ Wikipedia reference note text.",
    files: [],
  },
  {
    id: "web-fnord",
    source: "web",
    made: "hand-made",
    types: ["text/html", "text/plain"],
    html: '<p>See <a href="#fnord">fnord</a> and <a href="#section-2">section two</a> for details.</p>',
    text: "See fnord and section two for details.",
    files: [],
  },
  {
    id: "web-plain",
    source: "web",
    made: "hand-made",
    types: ["text/html", "text/plain"],
    html: "<p>Plain paragraph copied from a web page.</p>",
    text: "Plain paragraph copied from a web page.",
    files: [],
  },
  {
    id: "screenshot-png",
    source: "screenshot",
    made: "hand-made",
    types: ["Files"],
    html: "",
    text: "",
    files: [{ name: "image.png", type: "image/png", size: 68 }],
  },
];

/** Returns a paste sample by id or throws if unknown. */
export function sampleById(id: string): PasteSample {
  const found = pasteSamples.find((sample) => sample.id === id);
  if (!found) {
    throw new Error(`Unknown paste sample: ${id}`);
  }
  return found;
}
