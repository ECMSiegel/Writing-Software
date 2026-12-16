import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { PeekContent, type PeekData } from "./Peek";
import { peekFromProject } from "../native/peek";
import type { Project } from "../model";

const data: PeekData = {
  title: "Essay",
  sections: [
    { title: "Opening", words: 120 },
    { title: "Conclusion", words: 42 },
  ],
  opening: "A first paragraph from the project.",
};

describe("PeekContent", () => {
  it("shows the title, every section title and word count, and the opening text", () => {
    const html = renderToStaticMarkup(createElement(PeekContent, { data }));
    expect(html).toContain("Essay");
    expect(html).toContain("Opening");
    expect(html).toContain("120 words");
    expect(html).toContain("Conclusion");
    expect(html).toContain("42 words");
    expect(html).toContain("A first paragraph from the project.");
  });

  it("renders a clear empty manuscript state", () => {
    const html = renderToStaticMarkup(
      createElement(PeekContent, {
        data: { ...data, sections: [], opening: "" },
      }),
    );
    expect(html).toContain("No sections yet");
    expect(html).not.toContain("<ol");
  });
});

describe("peekFromProject", () => {
  it("follows manuscript order, excludes fragments, counts words and clips by Unicode character", () => {
    const first = {
      id: "first",
      kind: "section" as const,
      title: "Opening",
      text: "🪶 ".repeat(700),
    };
    const second = {
      id: "second",
      kind: "section" as const,
      title: "Ending",
      text: "two\twords\nnow",
    };
    const fragment = {
      id: "fragment",
      kind: "fragment" as const,
      title: "Cut",
      text: "ignored",
    };
    const project = {
      id: "project",
      title: "Essay",
      order: ["first", "second"],
      entries: [second, fragment, first],
    } as Project;
    const peek = peekFromProject(project);
    expect(peek.title).toBe("Essay");
    expect(peek.sections).toEqual([
      { title: "Opening", words: 700 },
      { title: "Ending", words: 3 },
    ]);
    expect(Array.from(peek.opening)).toHaveLength(1200);
  });
  const titlePage = "Essay\n[Your name]\n[Course]\n[Instructor]\n[Date]";
  const sectionOf = (id: string, title: string, text: string) => ({ id, kind: "section" as const, title, text });
  const projectOf = (...entries: ReturnType<typeof sectionOf>[]) =>
    ({ id: "project", title: "Essay", order: entries.map((entry) => entry.id), entries }) as Project;

  it("skips a title page of the title and bracketed placeholders and opens at the next section", () => {
    const peek = peekFromProject(projectOf(sectionOf("a", "Title", titlePage), sectionOf("b", "Body", "The real opening.")));
    expect(peek.opening).toBe("The real opening.");
  });

  it("shows no opening when the only section is a title page", () => {
    expect(peekFromProject(projectOf(sectionOf("a", "Title", titlePage))).opening).toBe("");
  });

  it("keeps a first section with a bracket among words", () => {
    const peek = peekFromProject(projectOf(sectionOf("a", "Title", "[Draft] A real line.")));
    expect(peek.opening).toBe("[Draft] A real line.");
  });
});
