// The writer's words arrive as they are in the file: its letters, its notes, its lists and its spacing.
import { describe, expect, it } from "vitest";
import { importDocx, p, r } from "./docxTestKit"; // installs the parser stand-in
import { previewHtml } from "./htmlImport";
import { previewManuscript } from "./manuscript";
import { validateProject } from "../model";
import type { ImportDraft } from "./importLimits";
import { outline, type Node } from "./outline";

const blocksOf = (draft: { project: ImportDraft["project"] }) => draft.project.entries[0].content.content as Node[];

const shape = (draft: { project: ImportDraft["project"] }) => outline(blocksOf(draft));

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(parts.flatMap((part) => (typeof part === "string" ? [...new TextEncoder().encode(part)] : part))).buffer;
const utf16 = (text: string, big: boolean, mark = true) => {
  const out = new Uint8Array((text.length + (mark ? 1 : 0)) * 2);
  const view = new DataView(out.buffer);
  Array.from((mark ? "\ufeff" : "") + text).forEach((char, i) => view.setUint16(i * 2, char.charCodeAt(0), !big));
  return out.buffer;
};
const page = (charset: string, ...words: (string | number[])[]) =>
  bytes(`<html><head><meta http-equiv=Content-Type content="text/html; charset=${charset}"></head><body><p>`, ...words, "</p></body></html>");
const read = (file: ArrayBuffer) => previewHtml(file, "a.html");

describe("an HTML file is read in its own letters", () => {
  // "café “hi” — it’s" in windows-1252
  const west: (string | number[])[] = ["caf", [0xe9], " ", [0x93], "hi", [0x94], " ", [0x97], " it", [0x92], "s"];

  it("reads windows-1252 as the page names it", async () => {
    expect(shape(await read(page("windows-1252", ...west)))).toBe("p(café “hi” — it’s)");
  });

  it("reads iso-8859-1 as a browser does", async () => {
    expect(shape(await read(page("iso-8859-1", ...west)))).toBe("p(café “hi” — it’s)");
  });

  it("reads shift_jis named by a short meta tag", async () => {
    const draft = await read(bytes('<meta charset="shift_jis"><p>', [0x93, 0xfa, 0x96, 0x7b], "</p>"));
    expect(shape(draft)).toBe("p(日本)");
  });

  it("reads UTF-16 both ways, by its mark or by its first letter", async () => {
    for (const big of [false, true]) {
      for (const mark of [true, false]) {
        expect(shape(await read(utf16("<p>café — it’s</p>", big, mark)))).toBe("p(café — it’s)");
      }
    }
  });

  it("reads a UTF-8 page that says nothing", async () => {
    expect(shape(await read(bytes("<p>café — it’s</p>")))).toBe("p(café — it’s)");
    // A page read as ASCII up to its own declaration is not UTF-16, whatever it says.
    expect(shape(await read(bytes('<meta charset="utf-16"><p>café</p>')))).toBe("p(café)");
  });

  it("reads a UTF-8 page as UTF-8 when the charset it names is wrong or no charset at all", async () => {
    for (const named of ["iso-8859-1", "klingon-1"]) {
      const draft = await read(page(named, "café “hi” — it’s"));
      expect(shape(draft), named).toBe("p(café “hi” — it’s)");
      expect(draft.warnings, named).toEqual([]);
    }
    expect(shape(await read(page("ucs-2", "plain")))).toBe("p(plain)");
    expect(shape(await read(page("iso-2022-jp", [0x1b, 0x24, 0x42, 0x46, 0x7c, 0x4b, 0x5c, 0x1b, 0x28, 0x42])))).toBe("p(日本)");
  });

  it("keeps every other letter where some do not fit, and says so", async () => {
    const said = ["Some letters in this file may be wrong. Check accents, quotation marks and other special letters."];
    const kept = async (file: ArrayBuffer, words: string) => {
      const draft = await read(file);
      expect(shape(draft)).toBe(words);
      expect(draft.warnings).toEqual(said);
    };
    await kept(page("utf-8", "café it’s ", [0xe2, 0x80], " end"), "p(café it’s \ufffd end)");
    await kept(bytes("<p>café ", [0xe2, 0x80], " end</p>"), "p(café \ufffd end)");
    await kept(page("shift_jis", [0x93, 0xfa, 0x96, 0x7b, 0x93]), "p(日本\ufffd)");
    // It names no charset and is not UTF-8: windows-1252, as browsers take it.
    await kept(bytes("<p>caf", [0xe9], " it", [0x92], "s</p>"), "p(café it’s)");
    // Cut in the middle of a letter, in a line nobody sees.
    await kept(bytes('<meta charset="utf-8"><meta name="description" content="Un caf', [0xc3], '"><p>café</p>'), "p(café)");
  });
});

describe("the mark at the front of a file decides its letters", () => {
  const BOM = [0xef, 0xbb, 0xbf];
  const meta = (charset: string) => `<html><head><meta charset="${charset}"></head><body><p>`;

  it.each(["windows-1252"])("an ASCII page marked UTF-8 that names %s", async (charset) => {
    const draft = await read(bytes(BOM, meta(charset), "Hello world</p></body></html>"));
    expect(shape(draft)).toBe("p(Hello world)");
    expect(draft.warnings).toEqual([]);
  });

  it("a marked page with letters beyond ASCII", async () => {
    const draft = await read(bytes(BOM, meta("windows-1252"), "café — it’s</p></body></html>"));
    expect(shape(draft)).toBe("p(café — it’s)");
    expect(draft.warnings).toEqual([]);
  });

  it("a marked page with a broken letter keeps the rest, and says so", async () => {
    const draft = await read(bytes(BOM, meta("windows-1252"), "one ", [0xe9], " two</p></body></html>"));
    expect(shape(draft)).toBe("p(one \ufffd two)");
    expect(draft.warnings).toHaveLength(1);
  });
});

describe("the lines of an HTML source are not the lines of the writing", () => {
  const words = async (html: string) => shape(await previewHtml(html, "a.html"));

  it("makes one blank of a line end and its indent", async () => {
    expect(await words("<p>A paragraph that Pandoc\nwraps at seventy two\n    columns.</p>")).toBe("p(A paragraph that Pandoc wraps at seventy two columns.)");
  });

  it("keeps one blank round a word split over marks, with line ends at each edge", async () => {
    expect(await words("<p>\n  one\n<b>\ntwo\n</b>\nthree\n</p>")).toBe("p(one {two }three)");
    expect(await words("<p>one <b>two</b> three</p>")).toBe("p(one {two} three)");
  });

  it("leaves no blank at the start or end of a block or of a line", async () => {
    expect(await words("<h2>\n  Head\n</h2>\n<ul>\n <li>\n  item\n </li>\n</ul>")).toBe("h(Head) ul[li[p(item)]]");
    expect(await words("<p>\n  first\n  <br>\n  second\n</p>")).toBe("p(first/second)");
  });

  it("keeps no-break spaces and preformatted passages", async () => {
    expect(await words("<p>\u00a0\u00a0in\u00a0\u00a0set </p>")).toBe("p(\u00a0\u00a0in\u00a0\u00a0set)");
    expect(await words("<pre>a\n  b</pre>")).toBe("code(a\n  b)");
  });

  it("keeps the lines of words whose own style keeps them", async () => {
    expect(await words('<div style="white-space: pre-wrap"><p>first line\nsecond  line</p></div>')).toBe("p(first line\nsecond  line)");
  });

  it.each(["white-space: pre-line", "white-space-collapse: preserve-breaks"])("keeps the line ends and not the runs of blanks under %s", async (style) => {
    expect(await words(`<div style="${style}">\n  <p>  first   line \r\n   second\t line\n\n  third  </p>\n</div>`)).toBe("p(first line\nsecond line\n\nthird)");
    expect(await words(`<p style="${style}">one \n<b> two \n</b> three</p>`)).toBe("p(one\n{two\n}three)");
    expect(await words(`<p style="${style}">\n  a\n  </p>`)).toBe("p(\na\n)");
  });

  it("lets the nearest style decide", async () => {
    expect(await words('<div style="white-space: pre-wrap"><p style="white-space: normal">a\n  b</p></div>')).toBe("p(a b)");
  });

  it("reads a note the same way", async () => {
    const draft = await previewHtml('<p>a<a href="#fn1">1</a></p><section class="footnotes"><ol><li id="fn1">The\n<b>\nnote\n</b>\nitself.</li></ol></section>', "a.html");
    expect(draft.project.research?.footnotes?.[0].text).toBe("The note itself.");
  });
});

describe("a Word note numbered 0", () => {
  const note = (id: string, words: string, type = "") =>
    `<w:footnote${type ? ` w:type="${type}"` : ""} w:id="${id}">${p(r(words))}</w:footnote>`;
  const reference = (id: string) => `<w:r><w:footnoteReference w:id="${id}"/></w:r>`;

  it("comes in", async () => {
    const draft = await importDocx({ body: p(r("A"), reference("0")), footnotes: note("0", "The first note") });
    expect(draft.project.research?.footnotes?.map((f) => f.text)).toEqual(["The first note"]);
    expect(shape(draft)).toBe("p(A^)");
    expect(draft.warnings).toEqual([]);
  });

  it("is told from a separator by its type alone", async () => {
    const draft = await importDocx({
      body: p(r("A"), reference("0")),
      footnotes: note("-1", "line", "separator") + note("7", "line", "continuationSeparator") + note("8", "line", "continuationNotice") + note("0", "Mine"),
    });
    expect(draft.project.research?.footnotes?.map((f) => f.text)).toEqual(["Mine"]);
  });
});

describe("a Markdown file with an item that is empty or begins with something else", () => {
  const md = (text: string) => {
    const preview = previewManuscript(bytes(text), "a.md");
    expect(() => validateProject(preview.project)).not.toThrow();
    return shape(preview);
  };

  it.each([
    ["-", "ul[li[p()]]"],
    ["1.", "ol[li[p()]]"],
    ["- # Head", "ul[li[p() h(Head)]]"],
    ["- > said", "ul[li[p() quote[p(said)]]]"],
    ["- - a", "ul[li[p() ul[li[p(a)]]]]"],
    ["- ```\n  x\n  ```", "ul[li[p() code(x)]]"],
    [">", "quote[p()]"],
    ["one\n\n-\n- two", "p(one) ul[li[p()] li[p(two)]]"],
  ])("opens %j", (text, expected) => {
    expect(md(text)).toBe(expected);
  });

  it("adds no empty paragraph where none is needed", () => {
    expect(md("- a\n\n  # H\n\n> b")).toBe("ul[li[p(a) h(H)]] quote[p(b)]");
  });

  it("opens code that stands inside bold words or in a link", () => {
    expect(md("**`dig()`** and [`man`](https://example.com)")).toBe("p({dig()} and {man})");
  });
});

