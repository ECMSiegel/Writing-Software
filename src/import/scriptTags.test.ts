import type { JSONContent } from "@tiptap/react";
import { describe, expect, it } from "vitest";
import { newProject, validateProject, type Project } from "../model";
import { exportMarkdownBundle, importMarkdownBundle } from "../export/markdownBundle";
import { parityProject, PARITY_SIDEBAR_NAMES, PARITY_TITLE } from "../export/parityFixture";
import { projectMarkdown, projectPlainText } from "../export/textExport";
import { cell, para, table } from "../export/media-fixtures";
import { parseManuscript } from "./manuscript";

const text = (value: string, ...marks: (string | { type: string; attrs: object })[]): JSONContent => ({
  type: "text",
  text: value,
  ...(marks.length ? { marks: marks.map((m) => (typeof m === "string" ? { type: m } : m)) } : {}),
});
const link = { type: "link", attrs: { href: "https://example.com/a" } };

function written(content: JSONContent[], footnotes: { id: string; text: string }[] = []): Project {
  const project = newProject("Tags");
  project.entries[0].content = { type: "doc", content };
  project.research = { sources: [], notes: [], footnotes };
  return project;
}

/** Every block in order as its type and its words, each stretch of words with its marks. */
function shape(node: JSONContent): string[] {
  const out: string[] = [];
  let last = "";
  const walk = (n: JSONContent) => {
    if (n.type === "text") {
      const marks = (n.marks ?? []).map((m) => (m.type === "link" ? `link ${m.attrs?.href}` : m.type)).sort().join(",");
      if (out.length && last === marks) out[out.length - 1] = out[out.length - 1].replace(/\[[^\]]*\]$/, "") + n.text + `[${marks}]`;
      else out.push(`${n.text}[${marks}]`);
      last = marks;
      return;
    }
    out.push(n.type!);
    last = "\0";
    (n.content ?? []).forEach(walk);
  };
  (node.content ?? []).forEach(walk);
  return out;
}

const importers = {
  "single file": async (markdown: string) => parseManuscript(markdown, "a.md"),
  bundle: async (markdown: string) => {
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    zip.file("manuscript.md", markdown);
    return (await importMarkdownBundle(await zip.generateAsync({ type: "uint8array" }), "a.zip")).project;
  },
};

describe.each(Object.entries(importers))("raised and lowered words through the %s importer", (name, read) => {
  async function roundTrip(project: Project): Promise<Project> {
    const back =
      name === "bundle"
        ? (await importMarkdownBundle(await exportMarkdownBundle(project, new Map()), "a.zip")).project
        : await read(projectMarkdown(project));
    validateProject(back);
    return back;
  }
  const same = async (...content: JSONContent[]) => {
    const back = await roundTrip(written(content));
    expect(shape(back.entries[0].content)).toEqual(shape({ type: "doc", content }));
  };

  it("keeps raised bold and raised italic", async () => {
    await same(para(text("H"), text("2", "superscript", "bold"), text("O, the 1"), text("st", "superscript", "italic"), text(" one")));
  });
  it("keeps lowered words that are a link", async () => {
    await same(para(text("see "), text("two", "subscript", link), text(" here")));
  });
  it("keeps a link inside raised words", async () => {
    await same(para(text("a "), text("raised ", "superscript"), text("link", "superscript", link), text(" more", "superscript"), text(" end")));
  });
  it("keeps raised and lowered spaces, struck words and words in a heading, a list and a quote", async () => {
    await same(
      { type: "heading", attrs: { level: 2 }, content: [text("E = mc"), text("2", "superscript")] },
      { type: "bulletList", content: [{ type: "listItem", content: [para(text("x"), text(" y ", "subscript"), text("z"))] }] },
      { type: "blockquote", content: [para(text("gone", "superscript", "strike"), text(" now"))] },
    );
  });
  it("keeps raised and lowered words in a table cell", async () => {
    const content = [table([cell("tableHeader", para(text("H"), text("2", "subscript"), text("O")))], [cell("tableCell", para(text("x"), text("2", "superscript", "bold")))])];
    // The single file importer keeps a table as its Markdown words, so only the bundle gives cells back.
    const back = await roundTrip(written(content));
    const words = JSON.stringify(back.entries[0].content);
    expect(words).not.toContain("<su");
    expect(words).toContain('"subscript"');
    expect(words).toContain('"superscript"');
  });

  it("leaves typed tags as words: paragraph, heading, note and code", async () => {
    const typed = "<sup>2</sup> and <sub>x</sub> and \\<sup>y</sup>";
    const project = written(
      [
        { type: "heading", attrs: { level: 2 }, content: [text(typed)] },
        para(text(typed), { type: "footnoteReference", attrs: { id: "n" } }),
        para(text(typed, "code"), text(" "), text(typed, "bold")),
        { type: "codeBlock", attrs: { language: null }, content: [text(typed)] },
      ],
      [{ id: "n", text: typed }],
    );
    const back = await roundTrip(project);
    // A code block comes back with a last line break, as it did before this file knew any tag.
    const drop = (lines: string[]) => lines.filter((line) => line !== "footnoteReference").map((line) => line.replace("\n[]", "[]"));
    expect(drop(shape(back.entries[0].content))).toEqual(drop(shape(project.entries[0].content)));
    expect(back.research?.footnotes.map((n) => n.text)).toEqual([typed]);
  });
  it("leaves a typed tag as words when a mark Markdown drops splits it", async () => {
    // Underline writes nothing, so the pieces stand side by side in the file: both tags of each pair are split.
    for (const [a, b, c] of [["<", "sup>a<", "/sup>"], ["<s", "up>a</", "sup>"], ["<su", "b>a</s", "ub>"], ["<sup", ">a</su", "p>"], ["<sub", ">a</sub", ">"]]) {
      const back = await roundTrip(written([para(text(a, "underline"), text(b), text(c, "underline"))]));
      expect(shape(back.entries[0].content)).toEqual(["paragraph", `${a}${b}${c}[]`]);
    }
  });
  it("leaves typed tags in a table cell as words", async () => {
    const back = await roundTrip(written([table([cell("tableHeader", para(text("<sup>2</sup>")))], [cell("tableCell", para(text("<sub>3</sub>", "bold")))])]));
    const words = JSON.stringify(back.entries[0].content);
    expect(words).not.toContain('"superscript"');
    expect(words).not.toContain('"subscript"');
    expect(back.entries[0].text).toContain("<sup>2</sup>");
    expect(back.entries[0].text).toContain("<sub>3</sub>");
  });

  it("keeps unpaired tags from an outside file as words", async () => {
    const back = await read("a<sup>b\n\n<sup>c\nd</sup>\n\n<sup>e<sub>f</sup>g</sub>\n\n</sub>h<SUP>i</SUP>");
    validateProject(back);
    expect(shape(back.entries[0].content)).toEqual([
      "paragraph", "a<sup>b[]",
      "paragraph", "<sup>c[]", "hardBreak", "d</sup>[]",
      "paragraph", "e<sub>f[superscript]", "g</sub>[]",
      "paragraph", "</sub>h<SUP>i</SUP>[]",
    ]);
  });
  it("gives a piece of text the inner of two pairs, and code neither", async () => {
    const back = await read("<sup><sub>a</sub>b</sup> <sup>`c`</sup> [<sub>d</sub>](https://example.com/a)");
    validateProject(back);
    expect(shape(back.entries[0].content)).toEqual([
      "paragraph", "a[subscript]", "b[superscript]", " []", "c[code]", " []", "d[link https://example.com/a,subscript]",
    ]);
  });
});

it("does not call the four tags HTML", async () => {
  const { previewManuscript } = await import("./manuscript");
  const warnings = (value: string) => previewManuscript(new TextEncoder().encode(value).buffer as ArrayBuffer, "a.md").warnings;
  expect(warnings("x<sup>2</sup> H<sub>2</sub>O")).toEqual([]);
  expect(warnings("x<sup>2</sup> <b>y</b>")).toEqual(["HTML is kept as text and never run, but for <sup> and <sub>: they raise and lower the words between them."]);
});

describe.each(Object.entries(importers))("notes the text does not cite, through the %s importer", (_, read) => {
  const lines = (project: Project) => (project.entries[0].content.content ?? []).map((block) => (block.content ?? []).map((n) => n.text ?? "*").join(""));

  it("are in the writing as text, whatever they say", async () => {
    for (const [file, found] of [
      ["Body\n\n[^ref]: https://example.org", ["Body", "[^ref]: https://example.org"]],
      ["Body\n\n[^ref]: word", ["Body", "[^ref]: word"]],
      ["Text[^1]\n\n[^1]: First\n[^1]: Second", ["Text*", "[^1]: Second"]],
      ["Body\n\n[^ref]: One\n\n    [x]: https://example.org\n\n    > [y]: two", ["Body", "[^ref]: One", "[x]: https://example.org", "> [y]: two"]],
      ["[^ref]: https://example.org", ["[^ref]: https://example.org"]],
    ] as const) {
      const project = await read(file);
      validateProject(project);
      expect(lines(project), file).toEqual(found);
      for (const line of found) expect(project.entries[0].text.replace(/\s+/g, " ")).toContain(line.replace("*", ""));
      // Written out and read again, twice: the same lines.
      const again = await read(projectMarkdown(project));
      expect(lines(again).slice(-found.length), file).toEqual(found);
      expect(lines(await read(projectMarkdown(again))).slice(-found.length), file).toEqual(found);
    }
  });

  it("nor is a note lost whose name this app does not read, or one in a quote or a list", async () => {
    for (const [file, line] of [["Body[^\u00e4]\n\n[^\u00e4]: https://example.org", "[^\u00e4]: https://example.org"], ["Body\n\n> [^1]: word", "[^1]: word"], ["Body\n\n- [^1]: word", "[^1]: word"]])
      expect((await read(file)).entries[0].text, file).toContain(line);
    // An ordinary link by reference is still a link.
    expect(shape((await read("A [link][1].\n\n[1]: https://example.com/a")).entries[0].content)).toEqual(["paragraph", "A []", "link[link https://example.com/a]", ".[]"]);
  });
});

describe("what the Markdown and text files hold", () => {
  for (const which of ["screenplay", "chicago"] as const)
    it(`the manuscript, notes and bibliography only (${which})`, () => {
      const project = parityProject(which);
      project.entries.push({ ...project.entries[0], id: "loose", kind: "fragment", title: "Loose fragment" });
      project.research!.notes = [{ id: "kept", kind: "quote", text: "A captured passage", sourceId: "book", locator: "12" }];
      const markdown = projectMarkdown(project);
      const plain = projectPlainText(project);
      for (const file of [markdown, plain]) {
        for (const name of [...PARITY_SIDEBAR_NAMES, "Fragments", "Loose fragment", "Research notes", "A captured passage"])
          expect(file).not.toContain(name);
        expect(file.includes(PARITY_TITLE)).toBe(which === "screenplay");
        expect(file).toContain("Chapter One");
        expect(file).toContain("Bibliography");
      }
      expect(markdown).toContain("Water is H<sub>2</sub>O and x<sup>2</sup>.");
      expect(plain).toContain("Water is H2O and x2.");
    });
});
