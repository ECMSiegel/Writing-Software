import { describe, it, expect } from "vitest";
import type { JSONContent } from "@tiptap/react";
import { newProject, type Project } from "./model";
import { projectMarkdown } from "./export/textExport";
import { parseManuscript } from "./import/manuscript";

function createDocWithRefs(...refIds: string[]): JSONContent {
  const paragraphs: JSONContent[] = refIds.map((id, index) => ({
    type: "paragraph",
    content: [
      { type: "text", text: `Claim paragraph ${index + 1} with reference ` },
      { type: "footnoteReference", attrs: { id } },
      { type: "text", text: "." },
    ],
  }));
  return {
    type: "doc",
    content: paragraphs,
  };
}

function buildProject(
  title: string,
  footnotes: { id: string; text: string }[]
): Project {
  const p = newProject(title);
  p.entries[0].title = "Chapter 1";
  p.entries[0].content = createDocWithRefs(...footnotes.map((f) => f.id));
  p.entries[0].text = "";
  p.research = {
    sources: [],
    notes: [],
    footnotes: footnotes.map((f) => ({ id: f.id, text: f.text })),
  };
  return p;
}

describe("Adversarial WP4 Stress Testing", () => {
  describe("2. Footnotes with internal line breaks and Markdown formatting", () => {
    it("preserves Markdown formatting: *italic*, **bold**, `code`, and > blockquotes", () => {
      const formattedText =
        "Para 1 has *italic* and **bold** formatting.\n\n" +
        "Para 2 has `inline code span` and `code with spaces`.\n\n" +
        "Para 3 has > quote style text and [brackets] and #hash symbols.";

      const p = buildProject("Formatted", [{ id: "fn-fmt", text: formattedText }]);
      const md1 = projectMarkdown(p);
      const imp1 = parseManuscript(md1, "fmt.md");

      expect(imp1.research?.footnotes).toHaveLength(1);
      expect(imp1.research?.footnotes[0].text).toBe(formattedText);

      const md2 = projectMarkdown(imp1);
      const imp2 = parseManuscript(md2, "fmt2.md");
      expect(imp2.research?.footnotes[0].text).toBe(formattedText);
    });

    it("preserves footnotes containing markdown footnote syntax as literal text", () => {
      const literalSyntax =
        "Note mentioning [^2] literally and [^other] without breaking parser.\n\n" +
        "Continuation paragraph discussing [^99] references.";

      const p = buildProject("Literal Syntax", [{ id: "fn-lit", text: literalSyntax }]);
      const md1 = projectMarkdown(p);
      const imp1 = parseManuscript(md1, "lit.md");

      expect(imp1.research?.footnotes).toHaveLength(1);
      expect(imp1.research?.footnotes[0].text).toBe(literalSyntax);

      const md2 = projectMarkdown(imp1);
      const imp2 = parseManuscript(md2, "lit2.md");
      expect(imp2.research?.footnotes[0].text).toBe(literalSyntax);
    });

    it("handles complex punctuation, URLs, math symbols, and unicode", () => {
      const complexText =
        "Title: *A Treatise on (X + Y > Z)* & Other Oddities — § 4.2.\n\n" +
        "URL: https://example.com/path?a=1&b=2#section.\n\n" +
        "Math & quotes: 5 * 10 = 50, \"Double\", 'Single', `a_b_c`, \\backslash\\.\n\n" +
        "Unicode: 漢字, русский, العربية, 🚀 emoji.";

      const p = buildProject("Complex Text", [{ id: "fn-complex", text: complexText }]);
      const md1 = projectMarkdown(p);
      const imp1 = parseManuscript(md1, "complex.md");

      expect(imp1.research?.footnotes).toHaveLength(1);
      expect(imp1.research?.footnotes[0].text).toBe(complexText);

      const md2 = projectMarkdown(imp1);
      const imp2 = parseManuscript(md2, "complex2.md");
      expect(imp2.research?.footnotes[0].text).toBe(complexText);
    });
  });

  describe("5. Edge Cases & Boundary Conditions", () => {
    it("handles empty and whitespace-only footnote text gracefully", () => {
      const p = buildProject("Empty Notes", [
        { id: "fn-empty", text: "" },
        { id: "fn-space", text: "   " },
      ]);
      const md = projectMarkdown(p);
      const imp = parseManuscript(md, "empty.md");

      expect(imp.research?.footnotes).toHaveLength(2);
      expect(imp.research?.footnotes[0].text).toBe("");
      expect(imp.research?.footnotes[1].text).toBe("");
    });
  });

  describe("7. Citations and Note Context Round-Trip", () => {
    it("exports source citations in footnotes and re-imports them cleanly", () => {
      const p = buildProject("Citations", [
        { id: "fn-cit", text: "Placeholder" },
      ]);
      p.research!.sources = [
        {
          id: "src1",
          kind: "book",
          title: "The Roman Republic",
          authors: ["Marcus Cicero"],
          publisher: "Rome Press",
          year: "44 BC",
        },
      ];
      p.research!.footnotes = [
        {
          id: "fn-cit",
          sourceId: "src1",
          text: "Additional comment on Cicero.",
          locator: "42",
        },
      ];

      const md1 = projectMarkdown(p);
      expect(md1).toContain("Marcus Cicero, The Roman Republic (Rome Press, 44 BC), 42.");
      expect(md1).toContain("Additional comment on Cicero.");

      const imp1 = parseManuscript(md1, "cit.md");
      expect(imp1.research?.footnotes).toHaveLength(1);
      expect(imp1.research?.footnotes[0].text).toContain("Marcus Cicero, The Roman Republic (Rome Press, 44 BC), 42.");
      expect(imp1.research?.footnotes[0].text).toContain("Additional comment on Cicero.");
    });
  });
});
