import { describe, expect, it } from "vitest";
import "./docxTestKit"; // installs the parser stand-in
import { previewHtml } from "./htmlImport";
import type { ImportDraft } from "./importLimits";

type Node = { type?: string; text?: string; content?: Node[] };

/** The first block of the imported text: its words, and "*" where a note's marker stands. */
const first = (draft: ImportDraft) =>
  ((draft.project.entries[0].content.content as Node[])[0].content ?? []).map((n) => (n.type === "footnoteReference" ? "*" : n.text)).join("");

const list = (id: string) => `<section class="footnotes"><ol><li id="${id}">Minutes, page 4.</li></ol></section>`;

describe("an ordinary link whose address looks like a note's", () => {
  const link = `<a href="#cite_note-source">the full committee report</a>`;

  it("keeps its words", async () => {
    const draft = await previewHtml(`<p>Read ${link} before voting.<sup><a href="#cite_note-source">[1]</a></sup></p>${list("cite_note-source")}`, "a.html");
    expect(first(draft)).toBe("Read the full committee report before voting.*");
  });

  it("keeps them when it is raised", async () => {
    const draft = await previewHtml(`<p>Read <sup>${link}</sup>.<sup><a href="#cite_note-source">[1]</a></sup></p>${list("cite_note-source")}`, "a.html");
    expect(first(draft)).toBe("Read the full committee report.*");
  });

  it("is still a marker when the file says it is one", async () => {
    for (const marker of [
      `<a class="footnote-ref" href="#cite_note-source">see the minutes</a>`,
      `<sup class="footnote-ref"><a href="#cite_note-source">see the minutes</a></sup>`,
    ]) {
      const draft = await previewHtml(`<p>Read${marker}</p>${list("cite_note-source")}`, "a.html");
      expect(first(draft)).toBe("Read*");
      expect(draft.counts.notes).toBe(1);
    }
  });
});

describe("a link whose address writes an accented letter as a code", () => {
  const marker = (href: string) => `<p>Read<sup class="footnote-ref"><a href="${href}">1</a></sup></p>`;
  const note = (id: string, hidden = "") => `<section class="footnotes"${hidden}><ol><li id="${id}">Coffee.</li></ol></section>`;

  it("leads to its note, shown or hidden", async () => {
    for (const [name, coded] of [["cite_note-Café-1", "#cite_note-Caf%C3%A9-1"], ["fn-café", "#fn-caf%c3%a9"]]) {
      for (const hidden of ["", " hidden"]) {
        const draft = await previewHtml(marker(coded) + note(name, hidden), "a.html");
        expect(first(draft)).toBe("Read*");
        expect(draft.project.research?.footnotes.map((n) => n.text)).toEqual(["Coffee."]);
        expect(draft.warnings).toEqual([]);
      }
    }
  });

  it("takes a name spelled with the code itself first, and a % that means nothing as it is", async () => {
    for (const name of ["cite_note-a%20b", "cite_note-50%"]) {
      const draft = await previewHtml(marker(`#${name}`) + note(name), "a.html");
      expect(first(draft)).toBe("Read*");
      expect(draft.project.research?.footnotes.map((n) => n.text)).toEqual(["Coffee."]);
    }
  });
});

describe("a note that is kept and has no marker in the text", () => {
  const section = (...items: string[]) => `<section class="footnotes"><ol>${items.join("")}</ol></section>`;
  const said = async (body: string) => (await previewHtml(body, "a.html")).warnings.filter((w) => w.includes("marker"));

  it("is said in the preview", async () => {
    const draft = await previewHtml(`<p>Evidence<sup><a href="#fn1a">1</a></sup></p>${section(`<li id="fn1a">Witness corrected the date.</li>`)}`, "a.html");
    expect(first(draft)).toBe("Evidence1");
    expect(draft.project.research?.footnotes.map((n) => n.text)).toEqual(["Witness corrected the date."]);
    expect(draft.warnings).toContain("1 note has no marker in the text. It is kept with the project, but exports leave it out.");
  });

  it("counts only those", async () => {
    expect(
      await said(
        `<p>One<sup><a href="#fn1">1</a></sup></p><table><tr><td>Two<sup><a href="#fn2">2</a></sup></td></tr></table>` +
          section(`<li id="fn1">a</li>`, `<li id="fn2">b</li>`, `<li id="x8">c</li>`, `<li id="x9">d</li>`),
      ),
    ).toEqual(["2 notes have no marker in the text. They are kept with the project, but exports leave them out."]);
  });

  it("says nothing when every note has its marker", async () => {
    expect(await said(`<p>One<sup><a href="#fn1">1</a></sup></p>${section(`<li id="fn1">a</li>`)}`)).toEqual([]);
  });
});
