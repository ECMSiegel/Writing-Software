import { describe, expect, it } from "vitest";
import { importDocx, p, r } from "./docxTestKit";

const note = (tag: "footnote" | "endnote", id: string, text: string, type = "") =>
  `<w:${tag} w:id="${id}"${type ? ` w:type="${type}"` : ""}><w:p>${text ? r(text) : ""}</w:p></w:${tag}>`;
const sepEnd = note("endnote", "-1", "", "separator") + note("endnote", "0", "", "continuationSeparator");
const sepFoot = note("footnote", "-1", "", "separator") + note("footnote", "0", "", "continuationSeparator");
const ref = (tag: "footnote" | "endnote", id: string) => `<w:r><w:${tag}Reference w:id="${id}"/></w:r>`;
const refsIn = (n: any): any[] =>
  n?.type === "footnoteReference" ? [n] : (n?.content ?? []).flatMap((c: any) => refsIn(c));

describe("Word endnotes arrive as notes", () => {
  it("(a) endnotes only: notes, counts and placement", async () => {
    const d = await importDocx({
      body: p(r("A"), ref("endnote", "1")) + p(r("B"), ref("endnote", "2")),
      endnotes: sepEnd + note("endnote", "1", "First end") + note("endnote", "2", "Second end"),
    });
    const e = d.project.entries[0];
    expect(refsIn(e.content)).toHaveLength(2);
    expect(d.project.research?.footnotes?.map((f) => f.text)).toEqual(["First end", "Second end"]);
    expect(d.counts.notes).toBe(2);
    expect(d.project.documentSettings?.notes).toBe("end");
  });

  it("(b) footnotes only: as before, no placement", async () => {
    const d = await importDocx({ body: p(r("A"), ref("footnote", "1")), footnotes: sepFoot + note("footnote", "1", "Foot") });
    expect(d.project.research?.footnotes).toHaveLength(1);
    expect(d.project.documentSettings?.notes).toBeUndefined();
  });

  it("(c) both: all become notes, placement left alone, warning", async () => {
    const d = await importDocx({
      body: p(r("A"), ref("footnote", "1"), r("B"), ref("endnote", "1")),
      footnotes: sepFoot + note("footnote", "1", "Foot"),
      endnotes: sepEnd + note("endnote", "1", "End"),
    });
    expect(d.project.research?.footnotes).toHaveLength(2);
    expect(refsIn(d.project.entries[0].content)).toHaveLength(2);
    expect(d.project.documentSettings?.notes).toBeUndefined();
    expect(d.warnings).toContain("This file has footnotes and endnotes; all of them became notes.");
  });

  it("(d) a missing endnote id keeps the plain-text fallback and a warning", async () => {
    const d = await importDocx({ body: p(r("A"), ref("endnote", "7")), endnotes: sepEnd + note("endnote", "1", "End") });
    expect(d.project.entries[0].text).toContain("[7]");
    expect(d.warnings.some((w) => w.includes("'7'"))).toBe(true);
    expect(refsIn(d.project.entries[0].content)).toHaveLength(0);
  });

  it("(e) endnote id 1 and footnote id 1 do not collide", async () => {
    const d = await importDocx({
      body: p(ref("footnote", "1"), ref("endnote", "1")),
      footnotes: sepFoot + note("footnote", "1", "Foot one"),
      endnotes: sepEnd + note("endnote", "1", "End one"),
    });
    const ids = refsIn(d.project.entries[0].content).map((n) => n.attrs.id);
    const texts = ids.map((id) => d.project.research?.footnotes?.find((f) => f.id === id)?.text);
    expect(texts).toEqual(["Foot one", "End one"]);
  });
});
