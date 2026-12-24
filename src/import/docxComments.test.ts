import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { W, docxFile, importDocx, p, r } from "./docxTestKit"; // also installs the parser stand-in
import { readWordComments } from "./docxComments";
import { previewDocx } from "./docxImport";
import { readEntryDocument, resolveCommentAnchor } from "../editor/commentAnchors";
import { validateProject, type Annotation } from "../model";
import type { ImportDraft } from "./importLimits";

const from = (id: number) => `<w:commentRangeStart w:id="${id}"/>`;
const to = (id: number) => `<w:commentRangeEnd w:id="${id}"/><w:r><w:commentReference w:id="${id}"/></w:r>`;
/** Comment `id` on these runs. */
const on = (id: number, ...runs: string[]) => from(id) + runs.join("") + to(id);
const note = (id: number, text = `Note ${id}`, author = "Ann") =>
  `<w:comment w:id="${id}" w:author="${author}" w:date="2026-01-02T03:04:05Z">${p(r(text))}</w:comment>`;
const file = (...comments: string[]) => ({ "word/comments.xml": `<w:comments xmlns:w="${W}">${comments.join("")}</w:comments>` });

/** Every comment of the draft, with whether it is on its words in the document the app reads, after a save and reopen. */
function placed(draft: ImportDraft) {
  const project = JSON.parse(JSON.stringify(draft.project)) as ImportDraft["project"];
  validateProject(project);
  const doc = readEntryDocument(project.entries[0])!;
  return (project.annotations ?? []).map((a: Annotation) => {
    const range = resolveCommentAnchor(a, doc);
    return {
      text: a.text,
      status: a.anchor?.status,
      words: range ? doc.textBetween(range.from, range.to, "\n") : null,
      range,
    };
  });
}
const words = (draft: ImportDraft) => placed(draft).map((c) => [c.text, c.status, c.words]);
const unplaced = (draft: ImportDraft) => draft.warnings.filter((w) => /comment/i.test(w));

describe("Word's comments come in as comments (D9)", () => {
  it("two comments with ranges are attached to their words, author first, nothing to warn of", async () => {
    const draft = await importDocx({
      body: p(r("The "), on(0, r("tide")), r(" turns at "), on(1, r("noon")), r(".")),
      extra: file(note(0, "Which one?"), note(1, "Sure?", "Bo")),
    });
    expect(words(draft)).toEqual([["Ann: Which one?", "attached", "tide"], ["Bo: Sure?", "attached", "noon"]]);
    expect(unplaced(draft)).toEqual([]);
    const [first] = draft.project.annotations!;
    expect([first.kind, first.resolved, first.entryId]).toEqual(["comment", false, draft.project.entries[0].id]);
    expect(first.createdAt).not.toBe("2026-01-02T03:04:05Z");
  });

  it("words that stand twice take their comment where Word had it", async () => {
    const draft = await importDocx({ body: p(r("Echo and "), on(0, r("Echo")), r(" again")), extra: file(note(0)) });
    const [comment] = placed(draft);
    expect([comment.words, comment.range?.from]).toEqual(["Echo", 10]);
  });

  it("over two paragraphs, a note mark, a heading, a list and a table cell", async () => {
    const heading = `<w:pPr><w:pStyle w:val="Heading1"/></w:pPr>`;
    const item = `<w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>`;
    const draft = await importDocx({
      body: [
        p(heading, on(0, r("Harbour"))),
        p(r("It ends "), from(1), r("here")),
        p(r("and starts"), to(1), r(" there")),
        p(on(2, r("before"), `<w:r><w:footnoteReference w:id="1"/></w:r>`, r("after"))),
        p(item, on(3, r("first item"))),
        p(item, r("second")),
        `<w:tbl><w:tr><w:tc>${p(r("a "), on(4, r("cell")))}</w:tc><w:tc>${p(r("other"))}</w:tc></w:tr></w:tbl>`,
      ].join(""),
      footnotes: `<w:footnote w:id="1">${p(r("The note."))}</w:footnote>`,
      extra: file(...[0, 1, 2, 3, 4].map((id) => note(id))),
    });
    expect(placed(draft).map((c) => c.words)).toEqual(["Harbour", "here\nand starts", "beforeafter", "first item", "cell"]);
    expect(unplaced(draft)).toEqual([]);
  });

  it("marks that stand between paragraphs, round a table row or a whole table count too", async () => {
    const row = (text: string) => `<w:tr><w:tc>${p(r(text))}</w:tc></w:tr>`;
    const draft = await importDocx({
      body: [
        from(0), p(r("one")), p(r("two")), to(0),
        `<w:tbl>${from(1)}${row("three")}${to(1)}<w:tr><w:tc>${from(2)}${p(r("four"))}${to(2)}</w:tc></w:tr></w:tbl>`,
      ].join(""),
      extra: file(note(0), note(1), note(2)),
    });
    expect(placed(draft).map((c) => c.words)).toEqual(["one\ntwo", "three", "four"]);
  });

  it("two on the same words, one inside another, a reply and a resolved one all come in, open", async () => {
    const draft = await importDocx({
      body: p(from(0), from(1), r("the "), on(2, r("long")), r(" tide"), to(0), to(1)),
      extra: {
        ...file(note(0), note(1, "A reply", "Bo"), note(2)),
        "word/commentsExtended.xml": `<w15:commentsEx xmlns:w15="x"><w15:commentEx w15:paraId="1" w15:done="1"/></w15:commentsEx>`,
      },
    });
    expect(words(draft)).toEqual([
      ["Ann: Note 0", "attached", "the long tide"], ["Bo: A reply", "attached", "the long tide"], ["Ann: Note 2", "attached", "long"],
    ]);
    expect(draft.project.annotations!.map((a) => a.resolved)).toEqual([false, false, false]);
  });

  it("an empty comment, no author, many lines, tabs and very long text are kept whole", async () => {
    const long = "word ".repeat(20000).trim();
    const lines = `<w:comment w:id="2"><w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="1"/></w:tabs></w:pPr><w:r><w:t>one</w:t><w:tab/><w:t>two</w:t><w:br/><w:t>three</w:t></w:r></w:p>` +
      `<w:p><w:hyperlink><w:r><w:t>four</w:t></w:r></w:hyperlink><w:del><w:r><w:delText>gone</w:delText></w:r></w:del></w:p></w:comment>`;
    const draft = await importDocx({
      body: p(on(0, r("a")), on(1, r("b")), on(2, r("c")), on(3, r("d"))),
      extra: file(`<w:comment w:id="0" w:author="Ann"><w:p/></w:comment>`, note(1, "No name", ""), lines, note(3, long)),
    });
    expect(placed(draft).map((c) => c.text)).toEqual(["Ann", "No name", "one\ttwo\nthree\nfour", `Ann: ${long}`]);
    expect(placed(draft).map((c) => c.words)).toEqual(["a", "b", "c", "d"]);
  });

  it("a point, a comment with no range, a range never closed come in unplaced and are counted", async () => {
    const draft = await importDocx({
      body: [
        p(r("x"), from(0), to(0), r("y")),
        p(from(2), r("never closed")),
        p(on(3, r("placed"))),
        p(r("the rest")),
      ].join(""),
      extra: file(note(0), note(1), note(2), note(3)),
    });
    expect(words(draft)).toEqual([
      ["Ann: Note 0", "detached", null], ["Ann: Note 1", "detached", null], ["Ann: Note 2", "detached", null], ["Ann: Note 3", "attached", "placed"],
    ]);
    expect(unplaced(draft)).toEqual(["4 comments came in; 3 could not be placed on words."]);
  });

  it("a comment whose words do not stand together here is unplaced, never put on words between them", async () => {
    const cell = (merge: string, inner: string) => `<w:tc><w:tcPr>${merge}</w:tcPr>${inner}</w:tc>`;
    // Row two of a merged column joins the cell above, so "other" comes between the comment's two pieces.
    const merged = await importDocx({
      body: `<w:tbl><w:tr>${cell(`<w:vMerge w:val="restart"/>`, p(r("top")))}${cell("", p(r("other")))}</w:tr>` +
        `<w:tr>${cell("<w:vMerge/>", p(from(0), r("under")))}${cell("", p(r("beside"), to(0)))}</w:tr></w:tbl>`,
      extra: file(note(0)),
    });
    expect(words(merged)).toEqual([["Ann: Note 0", "detached", null]]);
    expect(unplaced(merged)).toEqual(["1 comment came in; 1 could not be placed on words."]);
    const twice = await importDocx({ body: p(on(0, r("one")), r(" two "), on(0, r("three"))), extra: file(note(0)) });
    expect(words(twice)).toEqual([["Ann: Note 0", "detached", null]]);
  });

  it("an emoji as Word for Windows writes it is kept", async () => {
    const emoji = `<w:r><mc:AlternateContent xmlns:mc="m"><mc:Choice Requires="w16se"/><mc:Fallback><w:t>🙂</w:t></mc:Fallback></mc:AlternateContent></w:r>`;
    const draft = await importDocx({ body: p(on(0, r("x"))), extra: file(`<w:comment w:id="0">${p(r("Good "), emoji)}</w:comment>`) });
    expect(draft.project.annotations![0].text).toBe("Good 🙂");
    // In the writing too.
    const written = await importDocx({ body: p(on(0, r("So "), emoji), r(" yes")), extra: file(note(0)) });
    expect(written.project.entries[0].text).toContain("So 🙂 yes");
    expect(words(written)).toEqual([["Ann: Note 0", "attached", "So 🙂"]]);
  });

  it("a comment's words are read once: the fallback of two branches, moved and deleted words only where they went", async () => {
    const branches = `<w:r><mc:AlternateContent xmlns:mc="m" xmlns:w14="w"><mc:Choice Requires="w14"><w:t>today</w:t></mc:Choice>` +
      `<mc:Fallback><w:t>today</w:t></mc:Fallback></mc:AlternateContent></w:r>`;
    const moved = `<w:moveFrom>${r("moved ")}</w:moveFrom>${r("Keep ")}<w:moveTo>${r("moved ")}</w:moveTo>` +
      `<w:del><w:r><w:delText>gone </w:delText><w:t>gone</w:t></w:r></w:del>`;
    const draft = await importDocx({
      body: p(on(0, r("Echo")), on(1, r("!"))),
      extra: file(`<w:comment w:id="0" w:author="Ann">${p(branches)}</w:comment>`, `<w:comment w:id="1" w:author="Ann">${p(moved)}</w:comment>`),
    });
    expect(placed(draft).map((c) => c.text)).toEqual(["Ann: today", "Ann: Keep moved"]);
  });

  it("two branches with no fallback are not tracked changes", async () => {
    const bare = `<mc:AlternateContent xmlns:mc="m"><mc:Choice Requires="w14"/></mc:AlternateContent>`;
    const draft = await importDocx({ body: bare + p(r("x"), bare) });
    expect(draft.warnings.filter((w) => /tracked/i.test(w))).toEqual([]);
  });

  it("looking for comments refuses no file that came in before", async () => {
    let body = p(r("deep"));
    for (let i = 0; i < 40; i++) body = `<w:tbl><w:tr><w:tc>${body}</w:tc></w:tr></w:tbl>`;
    expect((await importDocx({ body })).project.entries[0].text).toContain("deep");
  });

  it("one comment alone that could not be placed", async () => {
    const draft = await importDocx({ body: p(r("x")), extra: file(note(0)) });
    expect(unplaced(draft)).toEqual(["1 comment came in; 1 could not be placed on words."]);
    expect(draft.project.annotations).toHaveLength(1);
  });

  it("500 comments", async () => {
    const ids = Array.from({ length: 500 }, (_, i) => i);
    const draft = await importDocx({ body: ids.map((i) => p(on(i, r(`word ${i}`)))).join(""), extra: file(...ids.map((i) => note(i))) });
    const all = placed(draft);
    expect(all).toHaveLength(500);
    expect(all.every((c, i) => c.words === `word ${i}` && c.text === `Ann: Note ${i}`)).toBe(true);
    expect(unplaced(draft)).toEqual([]);
  });

  it("a damaged comments.xml is said, not passed over, and the writing still comes in", async () => {
    const damaged = { "word/comments.xml": `<w:comments xmlns:w="${W}"><w:comment w:id="0"><w:p></w:comments>` };
    const marked = await importDocx({ body: p(on(0, r("one")), on(1, r("two"))), extra: damaged });
    expect(marked.project.entries[0].text).toBe("onetwo");
    expect(unplaced(marked)).toEqual(["2 comments could not be read from this file and were not imported."]);
    const bare = await importDocx({ body: p(r("x")), extra: damaged });
    expect(unplaced(bare)).toEqual(["Word's comments could not be read and were not imported."]);
  });

  it("a mark with no comment behind it is said", async () => {
    const draft = await importDocx({ body: p(on(0, r("one")), on(7, r("two"))), extra: file(note(0)) });
    expect(draft.project.annotations).toHaveLength(1);
    expect(unplaced(draft)).toEqual(["1 comment could not be read from this file and was not imported."]);
  });

  it("a file with no comments has no annotations", async () => {
    for (const extra of [undefined, file()]) {
      const draft = await importDocx({ body: p(r("x")), extra });
      expect([draft.project.annotations?.length ?? 0, unplaced(draft)]).toEqual([0, []]);
    }
  });

  it("readWordComments gives id, author, date and text", async () => {
    const zip = await JSZip.loadAsync(await docxFile({ body: p(r("x")), extra: file(note(4, "Hi", "Cy"), `<w:comment w:id="5">${p(r("Bare"))}</w:comment>`) }));
    expect(await readWordComments(zip)).toEqual([
      { id: "4", author: "Cy", date: "2026-01-02T03:04:05Z", text: "Hi" },
      { id: "5", author: "", date: null, text: "Bare" },
    ]);
    // The same through the whole import, which reads the file once.
    expect((await previewDocx(await docxFile({ body: p(r("x")), extra: file(note(4, "Hi", "Cy")) }), "a.docx")).project.annotations![0].text).toBe("Cy: Hi");
  });
});
