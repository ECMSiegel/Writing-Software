import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/core";
import { entry, newProject, type Entry, type Project } from "../../model";
import type { Footnote, Source } from "../types";
import { findQuotations } from "./quoteFind";

// Limits (D10), not tested as features: single curly quotes as outer quotes are not detected; typed quotes with no
// footnote marker are not checked; quotes inside footnote text are not checked; a quotation split over several
// textblocks outside a blockquote is not checked.

const withPdf: Source = { id: "s1", kind: "book", title: "Held", authors: ["Ada Writer"], year: "2020", pdf: { assetId: "a1", name: "held.pdf", byteLength: 10 } };
const noPdf: Source = { id: "s2", kind: "book", title: "Plain", authors: ["Bea Writer"], year: "2021" };

const t = (text: string, marks?: JSONContent["marks"]): JSONContent => ({ type: "text", text, ...(marks ? { marks } : {}) });
const ref = (id: string): JSONContent => ({ type: "footnoteReference", attrs: { id } });
const p = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

function build(contents: JSONContent[], footnotes: Footnote[] = [{ id: "f1", text: "", sourceId: "s1", locator: "12" }], sources: Source[] = [withPdf, noPdf]): Project {
  const project = newProject("Quotes");
  const entries: Entry[] = contents.map((content, index) => ({ ...entry("section", `Section ${index + 1}`), id: `e${index + 1}`, content }));
  return { ...project, entries, order: entries.map((e) => e.id), research: { ...project.research!, sources, footnotes } };
}
const one = (...inline: JSONContent[]) => findQuotations(build([doc(p(...inline))]));

describe("findQuotations", () => {
  it("(a) a curly quotation before a marker, period inside the marks", () => {
    const { quotations, skipped } = one(t("He wrote “the archive is open to all.”"), ref("f1"));
    expect(skipped).toBe(0);
    expect(quotations).toHaveLength(1);
    expect(quotations[0]).toMatchObject({ text: "the archive is open to all.", kind: "inline", otherQuotesBefore: 0, footnoteId: "f1", sourceId: "s1", assetId: "a1" });
  });

  it("(b) marker before or after the period that follows the closing mark", () => {
    expect(one(t("He said “open”"), ref("f1"), t(".")).quotations[0].text).toBe("open");
    expect(one(t("He said “open”."), ref("f1")).quotations[0].text).toBe("open");
    expect(one(t("He said “open” ,  "), ref("f1")).quotations[0].text).toBe("open");
  });

  it("(c) straight quotes", () => {
    expect(one(t('He said "open to all"'), ref("f1")).quotations[0].text).toBe("open to all");
  });

  it("(d) angle quotes", () => {
    expect(one(t("Il a dit «ouvert à tous»"), ref("f1")).quotations[0].text).toBe("ouvert à tous");
  });

  it("(e) two quoted fragments before one marker: the last only", () => {
    const curly = one(t("He called it “open” and “free to all”"), ref("f1"));
    expect(curly.quotations).toHaveLength(1);
    expect(curly.quotations[0]).toMatchObject({ text: "free to all", otherQuotesBefore: 1 });
    expect(one(t('"a" then "b" then "c"'), ref("f1")).quotations[0]).toMatchObject({ text: "c", otherQuotesBefore: 2 });
  });

  it("(e2) a nested curly quote is found by balance", () => {
    expect(one(t("She wrote “he said “no” twice”"), ref("f1")).quotations[0].text).toBe("he said “no” twice");
  });

  it("(f) a paraphrase before the marker is skipped and counted", () => {
    const result = one(t("The archive was open to all."), ref("f1"));
    expect(result.quotations).toEqual([]);
    expect(result.skipped).toBe(1);
  });

  it("(g) a footnote with no source, a missing footnote, or a source with no PDF is neither listed nor counted", () => {
    const footnotes: Footnote[] = [
      { id: "f1", text: "" },
      { id: "f2", text: "", sourceId: "s2" },
      { id: "f3", text: "", sourceId: "missing" },
    ];
    const result = findQuotations(build([doc(p(t("“a”"), ref("f1"), t(" “b”"), ref("f2"), t(" “c”"), ref("f3"), t(" “d”"), ref("nope")))], footnotes));
    expect(result).toEqual({ quotations: [], skipped: 0 });
  });

  it("(h) a block quote: the marker in its last paragraph gives the whole text", () => {
    const quote: JSONContent = { type: "blockquote", content: [p(t("First paragraph here.")), p(t("Second one."), ref("f1"))] };
    const { quotations, skipped } = findQuotations(build([doc(p(t("Intro.")), quote)]));
    expect(skipped).toBe(0);
    expect(quotations).toHaveLength(1);
    expect(quotations[0]).toMatchObject({ kind: "block", text: "First paragraph here. Second one.", otherQuotesBefore: 0 });
  });

  it("(h2) a marker in an earlier paragraph of a block quote follows the inline rule", () => {
    const quote: JSONContent = { type: "blockquote", content: [p(t("He wrote “open”"), ref("f1")), p(t("More."))] };
    expect(findQuotations(build([doc(quote)])).quotations[0]).toMatchObject({ kind: "inline", text: "open" });
  });

  it("(i) a quotation broken by a bold mark is one quotation", () => {
    const result = one(t("He wrote “the archive is "), t("open", [{ type: "bold" }]), t(" to all”"), ref("f1"));
    expect(result.quotations[0].text).toBe("the archive is open to all");
  });

  it("(j) the same footnote id used twice gives two quotations", () => {
    const result = findQuotations(build([doc(p(t("“one”"), ref("f1")), p(t("“two”"), ref("f1")))]));
    expect(result.quotations.map((q) => q.text)).toEqual(["one", "two"]);
  });

  it("(k) fragments are not walked", () => {
    const project = build([doc(p(t("“kept”"), ref("f1")))]);
    const fragment: Entry = { ...entry("fragment", "Loose"), id: "frag", content: doc(p(t("“ignored”"), ref("f1"))) };
    const result = findQuotations({ ...project, entries: [...project.entries, fragment], order: [...project.order, "frag"] });
    expect(result.quotations.map((q) => q.text)).toEqual(["kept"]);
  });

  it("(l) entries are visited in project.order", () => {
    const project = build([doc(p(t("“first”"), ref("f1"))), doc(p(t("“second”"), ref("f1")))]);
    const reordered = { ...project, order: ["e2", "e1"] };
    expect(findQuotations(reordered).quotations.map((q) => q.text)).toEqual(["second", "first"]);
  });

  it("(m) locator, holder name and entry title come from the footnote, source and entry", () => {
    const q = one(t("“x”"), ref("f1")).quotations[0];
    expect(q).toMatchObject({ locator: "12", holderName: "held.pdf", entryTitle: "Section 1", entryId: "e1" });
  });

  it("no locator stays undefined", () => {
    const project = build([doc(p(t("“x”"), ref("f1")))], [{ id: "f1", text: "", sourceId: "s1" }]);
    expect(findQuotations(project).quotations[0].locator).toBeUndefined();
  });

  it("an unbalanced closing mark (no opener) is skipped and counted", () => {
    expect(one(t("and so on”"), ref("f1"))).toEqual({ quotations: [], skipped: 1 });
  });

  it("a hard break counts as a space", () => {
    const result = one(t("He wrote “one"), { type: "hardBreak" }, t("two”"), ref("f1"));
    expect(result.quotations[0].text).toBe("one two");
  });
});
