import { describe, expect, it, vi } from "vitest";
import { PDFDocument, PDFPage } from "pdf-lib";
import { bundledFontDataUrls, decodeFontDataUrl, type PdfFontKey } from "../fonts";
import { PARITY_SIDEBAR_NAMES, parityFacts, parityProject, type ParityCase } from "../parityFixture";
import type { ExportProject } from "../document";
import { exportPdf, type PdfFontBytes } from "./index";

// The bundled bytes go in as injected bytes, so `embedFont` receives these very arrays and each draw's face is known.
const fontBytes = Object.fromEntries(
  Object.entries(bundledFontDataUrls).map(([key, url]) => [key, decodeFontDataUrl(url!)]),
) as PdfFontBytes;

type Draw = { page: number; text: string; x: number; y: number; size: number; width: number; face: string };
type Rule = { page: number; x: number; y: number; end: number };

/** Everything really drawn: the words with their page, size, place and face, and the underline and strike lines. */
async function drawn(project: ExportProject) {
  const pages: PDFPage[] = [];
  const draws: Draw[] = [];
  const rules: Rule[] = [];
  const faces = new Map<unknown, string>();
  const at = (page: PDFPage) => (pages.includes(page) || pages.push(page), pages.indexOf(page));
  const embed = PDFDocument.prototype.embedFont;
  const text = PDFPage.prototype.drawText;
  const line = PDFPage.prototype.drawLine;
  const spies = [
    vi.spyOn(PDFDocument.prototype, "embedFont").mockImplementation(async function (this: PDFDocument, bytes, options) {
      const font = await embed.call(this, bytes, options);
      const key = Object.keys(fontBytes).find((k) => fontBytes[k as PdfFontKey] === bytes);
      faces.set(font, key ? key.split(":").slice(0, 2).join(":") : "custom");
      return font;
    }),
    vi.spyOn(PDFPage.prototype, "drawText").mockImplementation(function (this: PDFPage, value, options) {
      draws.push({ page: at(this), text: value, x: options!.x!, y: options!.y!, size: options!.size!, width: options!.font!.widthOfTextAtSize(value, options!.size!), face: faces.get(options!.font)! });
      return text.call(this, value, options);
    }),
    vi.spyOn(PDFPage.prototype, "drawLine").mockImplementation(function (this: PDFPage, options) {
      rules.push({ page: at(this), x: options.start.x, y: options.start.y, end: options.end.x });
      return line.call(this, options);
    }),
  ];
  try {
    await exportPdf(project, fontBytes);
  } finally {
    spies.forEach((spy) => spy.mockRestore());
  }
  return { draws, rules };
}

/** The draws of one page as lines: what shares a baseline, in drawing order. */
function lines(draws: Draw[], page: number) {
  const out: Draw[][] = [];
  for (const d of draws.filter((d) => d.page === page)) {
    const last = out.at(-1);
    if (last && Math.abs(last[0].y - d.y) < 0.01) last.push(d);
    else out.push([d]);
  }
  return out;
}
const words = (line: Draw[]) => line.map((d) => d.text).join("");
const pageText = (draws: Draw[], page: number) => lines(draws, page).map(words).join("\n");

const MARGIN = 72;
const cases: ParityCase[] = ["blank", "screenplay", "chicago"];

describe.each(cases)("Classic PDF parity: %s", (which) => {
  const facts = parityFacts[which];
  let cached: ReturnType<typeof drawn> | undefined;
  const get = () => (cached ??= drawn(parityProject(which)));
  const layout = async () => {
    const { draws, rules } = await get();
    const count = Math.max(...draws.map((d) => d.page)) + 1;
    const all = Array.from({ length: count }, (_, page) => pageText(draws, page));
    const contents = all.findIndex((t) => /^Contents$/m.test(t));
    /** The line that is exactly these words, outside the contents page. */
    const find = (value: string) => {
      for (let page = 0; page < count; page++) {
        if (page === contents) continue;
        const here = lines(draws, page);
        const i = here.findIndex((l) => words(l).trim() === value);
        if (i >= 0) return { page, i, line: here[i], above: here[i - 1] };
      }
      throw new Error(`No line reads "${value}"`);
    };
    return { draws, rules, count, all, contents, find };
  };

  it("prints no section name, and the project name only where the template does (P1, P2)", async () => {
    const { all } = await layout();
    for (const name of PARITY_SIDEBAR_NAMES) expect(all.join("\n")).not.toContain(name);
    expect(all.join("\n").includes("Parity Project")).toBe(facts.titleLine);
  }, 60_000);

  it("lists exactly the headings, notes and bibliography, with the page each is on (P3, P9)", async () => {
    const { draws, contents, all } = await layout();
    const here = lines(draws, contents);
    const from = here.findIndex((l) => words(l) === "Contents");
    // The header words and the page number are not entries; every entry ends in dot leaders and a number.
    const listed = here.slice(from + 1).filter((l) => /\.{3,}/.test(words(l))).map((l) => ({
      level: l[0].x > MARGIN + 1 ? 2 : 1,
      text: words(l).replace(/\s*\.{3,}.*$/, ""),
      number: Number(/(\d+)$/.exec(words(l))![1]),
    }));
    expect(listed.map(({ level, text }) => ({ level, text }))).toEqual(facts.contents);
    for (const entry of listed) {
      const page = all.findIndex((t, i) => i !== contents && t.split("\n").some((l) => l.trim() === entry.text));
      // A title page is unnumbered, so its next page reads 1; otherwise page one reads 1.
      expect(entry.number, entry.text).toBe(which === "chicago" ? page : page + 1);
    }
  }, 60_000);

  it("draws each heading at its size and in its face, with its underline (P5, P6)", async () => {
    const { rules, find } = await layout();
    for (const heading of facts.headings) {
      const { line, page } = find(heading.text);
      for (const d of line) {
        const bold = heading.bold || (heading.text === "Part A" && d.text === "A");
        const style = bold ? (heading.italic ? "boldItalic" : "bold") : heading.italic ? "italic" : "regular";
        expect(d.size, `${heading.text}: ${d.text}`).toBe(heading.sizePt ?? 12);
        expect(d.face, `${heading.text}: ${d.text}`).toBe(`serif:${style}`);
      }
      const under = rules.filter((r) => r.page === page && Math.abs(r.y - (line[0].y - 2)) < 0.01);
      expect(under.length > 0, `${heading.text} underline`).toBe(heading.underline);
    }
  }, 60_000);

  it("raises and lowers the writer's words (P4)", async () => {
    const { draws, find } = await layout();
    const { page } = find("Chapter One");
    const onPage = draws.filter((d) => d.page === page);
    const after = (word: string) => onPage[onPage.findIndex((d) => d.text === word) + 1];
    const before = (word: string) => onPage[onPage.findIndex((d) => d.text === word)];
    for (const [word, script] of [["H", "sub"], ["x", "sup"]] as const) {
      const raised = after(word);
      expect(raised.text).toBe("2");
      expect(raised.size).toBeCloseTo(12 * 0.7, 5);
      expect(raised.y - before(word).y).toBeCloseTo(script === "sup" ? 12 * 0.33 : -12 * 0.2, 5);
    }
  }, 60_000);

  it("leaves 9 pt above a heading (P7)", async () => {
    const { find } = await layout();
    const { line, above } = find("Chapter One");
    // Lines are double-spaced, so the step is 24 pt; on Chicago the heading opens a page. In its own 40 pt line a
    // 20 pt heading stands 10.68 pt lower than the text would: half the extra room and a third of the extra letters.
    if (which === "chicago") expect(792 - MARGIN - 12 - line[0].y).toBeCloseTo(9, 5);
    else expect(above[0].y - line[0].y).toBeCloseTo(24 + 9 + 10.68, 5);
  }, 60_000);

  it("puts the header words alone at the top left and the number at its own place (P8)", async () => {
    const { draws, count } = await layout();
    for (let page = which === "chicago" ? 1 : 0; page < count; page++) {
      const top = draws.filter((d) => d.page === page && d.y > 792 - MARGIN);
      expect(top.map((d) => d.text).join("")).toBe("Siegel");
      expect(top[0].x).toBe(MARGIN);
      const foot = draws.filter((d) => d.page === page && d.y < MARGIN);
      expect(foot.map((d) => d.text).join("")).toBe(String(which === "chicago" ? page : page + 1));
      expect(foot[0].x).toBeGreaterThan(500);
    }
    if (which === "chicago") expect(draws.filter((d) => d.page === 0 && (d.y > 792 - MARGIN || d.y < MARGIN))).toEqual([]);
  }, 60_000);
});

/** One paragraph, or the given nodes, in a project that uses the given settings. */
function small(content: object[], settings: Partial<ExportProject["documentSettings"]> = {}) {
  const p = parityProject("blank", { toc: false, pageHeaderText: "", ...settings });
  p.entries = [{ ...p.entries[0], content: { type: "doc", content } as never }];
  p.order = [p.entries[0].id];
  return p;
}
const paragraph = (text: string, ...marks: string[]) => ({
  type: "paragraph",
  content: [{ type: "text", text, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) }],
});

// The text runs from 72 to 540 on Letter; an indent of 36 pt takes its own side of that away, as on the page.
it("centres and right-aligns an indented paragraph inside its indents", async () => {
  const aligned = (text: string, attrs: object) => ({ type: "paragraph", attrs, content: [{ type: "text", text }] });
  const { draws } = await drawn(small([
    aligned("Right", { textAlign: "right", indentLeft: "36pt" }),
    aligned("Middle", { textAlign: "center", indentLeft: "36pt" }),
    aligned("Short", { textAlign: "right", indentRight: "36pt" }),
    { type: "blockquote", content: [aligned("Quoted", { textAlign: "right" })] },
    { type: "bulletList", content: [{ type: "listItem", content: [aligned("Listed", { textAlign: "right" })] }] },
  ]));
  const end = (word: string) => {
    const d = draws.find((x) => x.text === word)!;
    return d.x + d.width;
  };
  expect(end("Right")).toBeCloseTo(540, 5);
  const middle = draws.find((d) => d.text === "Middle")!;
  expect(middle.x + middle.width / 2).toBeCloseTo((108 + 540) / 2, 5);
  expect(end("Short")).toBeCloseTo(504, 5);
  expect(end("Quoted")).toBeCloseTo(540, 5);
  expect(end("Listed")).toBeCloseTo(540, 5);
});

// The page puts these baselines 18.7 pt apart (measured in Chromium and WebKit); at 12 the letters run into each other.
it("keeps a heading with no space above it clear of the line above", async () => {
  const heading = { type: "heading", attrs: { level: 1, spaceBefore: "0pt" }, content: [{ type: "text", text: "Close" }] };
  const { draws } = await drawn(small([paragraph("gypsy"), heading, paragraph("after")], { lineSpacing: 1 }));
  const y = (word: string) => draws.find((d) => d.text === word)!.y;
  expect(y("gypsy") - y("Close")).toBeCloseTo(18.7, 1);
  expect(y("gypsy") - y("after")).toBeCloseTo(12 + 20, 5);
});

it("strikes a raised word through its own middle, and underlines on the line", async () => {
  const { draws, rules } = await drawn(small([{
    type: "heading",
    attrs: { level: 1 },
    content: [
      { type: "text", text: "Big", marks: [{ type: "strike" }] },
      { type: "text", text: "up", marks: [{ type: "superscript" }, { type: "strike" }, { type: "underline" }] },
    ],
  }]));
  const big = draws.find((d) => d.text === "Big")!;
  const up = draws.find((d) => d.text === "up")!;
  expect(big.size).toBe(20);
  expect(up.y - big.y).toBeCloseTo(20 * 0.33, 5);
  expect(rules.map((r) => r.y).sort((a, b) => a - b)).toEqual(
    [big.y - 2, big.y + 20 * 0.32, up.y + 20 * 0.7 * 0.32].sort((a, b) => a - b),
  );
});

// Cousine (Mono) has none of these; Arimo has all of them. One case for each kind of letter.
const borrowed: [string, string][] = [
  ["en space", "\u2002"],
  ["Latin letter", "\u2C6E"],
  ["Greek letter", "\u0370"],
  ["Cyrillic letter", "\u0514"],
];
describe("a letter the chosen face lacks", () => {
  it.each(borrowed)("is drawn from Arimo in the same style: %s", async (_, letter) => {
    const { draws } = await drawn(small([paragraph(`a${letter}b`, "bold")], { font: "mono" }));
    const own = draws.filter((d) => /^[ab]$/.test(d.text.trim()));
    expect(own.map((d) => d.face)).toEqual(["mono:bold", "mono:bold"]);
    expect(draws.find((d) => d.text.includes(letter))?.face).toBe("sans:bold");
  });

  it("is not needed for a zero-width space, which draws nothing", async () => {
    const { draws } = await drawn(small([paragraph("a\u200Bb"), paragraph("\u200B")], { font: "mono" }));
    expect(draws.map((d) => d.text).join("")).not.toContain("\u200B");
    expect(draws.filter((d) => d.y > MARGIN).map((d) => d.text).join("")).toBe("ab");
  });

  // Letters of no script of their own, which the old script check turned away in every face.
  it.each([["micro sign", "\u00B5"], ["Coptic letter", "\u03E2"]])(
    "is not refused when a bundled face has it: %s",
    async (_, letter) => {
      const { draws } = await drawn(small([paragraph(`a${letter}b`)]));
      expect(draws.map((d) => d.text).join("")).toContain(`a${letter}b`);
    },
  );

  // fontkit cannot measure these blank glyphs of Arimo and Cousine, so another face draws them.
  it.each([
    ["non-breaking space in Sans", "\u00A0", "sans", []],
    ["italic thin space in Mono", "\u2009", "mono", ["italic"]],
    ["bold italic en space in Mono", "\u2002", "mono", ["bold", "italic"]],
    ["italic non-breaking space in Sans", "\u00A0", "sans", ["italic"]],
  ])("does not refuse a blank glyph that cannot be measured: %s", async (_, letter, font, marks) => {
    const { draws } = await drawn(small([paragraph(`a${letter}b`, ...marks)], { font }));
    expect(draws.map((d) => d.text).join("")).toContain(`a${letter}b`);
  });

  it("draws nothing for a byte-order mark", async () => {
    const { draws } = await drawn(small([paragraph("a\uFEFFb")], { font: "mono" }));
    expect(draws.filter((d) => d.y > MARGIN).map((d) => d.text).join("")).toBe("ab");
  });

  it("is still refused when no bundled face has it", async () => {
    for (const letter of ["\u2003", "\u05D0"])
      await expect(exportPdf(small([paragraph(`a${letter}b`)], { font: "mono" }))).rejects.toThrow(
        "export it as DOCX, or choose Typst under PDF engine in Settings > Writing.",
      );
  });
});
