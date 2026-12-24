import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import type { JSONContent } from "@tiptap/react";
import { newProject, textOf, validateProject, type Annotation, type Project } from "../../model";
import { createCommentAnchor, resolveCommentAnchor, withCommentRevisions } from "../../editor/commentAnchors";
import { documentExtensions } from "../../editor/extensions";
import type { Footnote } from "../types";
import { switchMove } from "./switchMove";

// AP-24: the move rule. Chicago -> APA puts each in-text citation before its punctuation; APA -> Chicago puts back
// only what the switch moved and is still in place. Every doubtful case stays where it is.
const schema = getSchema(documentExtensions());
const t = (text: string, marks?: string[]): JSONContent => (marks ? { type: "text", marks: marks.map((type) => ({ type })), text } : { type: "text", text });
const m = (id: string): JSONContent => ({ type: "footnoteReference", attrs: { id } });
const para = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const cite = (id: string, extra: Partial<Footnote> = {}): Footnote => ({ id, text: "", sourceId: "s1", ...extra });

function project(blocks: JSONContent[], footnotes: Footnote[], more: JSONContent[][] = []): Project {
  const p = newProject("Switch move");
  p.entries[0].content = { type: "doc", content: blocks };
  more.forEach((content, i) => p.entries.push({ ...p.entries[0], id: `00000000-0000-4000-8000-00000000000${i}`, kind: "fragment", content: { type: "doc", content } }));
  p.entries = p.entries.map((e) => ({ ...e, text: textOf(e.content) }));
  p.research = { sources: [{ id: "s1", kind: "book", title: "Coastal Methods", authors: ["Tunde Okafor"], year: "2019" }], notes: [], footnotes };
  return p;
}
const blocksOf = (p: Project, entry = 0) => p.entries[entry].content.content!;
/** The text of a block with each mark written as [id]. */
const read = (block: JSONContent) => (block.content ?? []).map((n) => (n.type === "text" ? n.text : `[${n.attrs?.id}]`)).join("");
const flags = (p: Project) => Object.fromEntries(p.research!.footnotes.filter((n) => n.apaMove).map((n) => [n.id, n.apaMove]));
/** Deep-equal except what any content change moves: the entry's content revision (App's mutation boundary does the same). */
const stable = (p: Project) => ({ ...p, entries: p.entries.map(({ contentRevision: _r, ...e }) => e) });

function roundTrip(p: Project) {
  const apa = switchMove(p, "apa");
  const back = switchMove(apa.project, "chicago");
  return { apa, back };
}
/** Every document the move writes is one the editor would store (joined runs, no empty run) and the project still validates. */
const withoutBlockAttrs = (n: JSONContent): JSONContent => {
  const { attrs, content, ...rest } = n;
  return { ...rest, ...(n.type === "footnoteReference" ? { attrs } : {}), ...(content ? { content: content.map(withoutBlockAttrs) } : {}) };
};
function canonical(p: Project) {
  validateProject(JSON.parse(JSON.stringify(p)));
  for (const e of p.entries) expect(withoutBlockAttrs(schema.nodeFromJSON(e.content).toJSON())).toEqual(e.content);
}

describe("Chicago -> APA moves the punctuation after the citation", () => {
  it("a full stop: one space added before the mark, recorded on the note, and moved back exactly", () => {
    const p = project([para(t("Tide pools matter."), m("a"), t(" Next."))], [cite("a")]);
    const { apa, back } = roundTrip(p);
    expect(apa.moved).toBe(1);
    expect(read(blocksOf(apa.project)[0])).toBe("Tide pools matter [a]. Next.");
    expect(flags(apa.project)).toEqual({ a: { punctuation: ".", space: true, marks: 1 } });
    canonical(apa.project);
    expect(back.moved).toBe(1);
    expect(stable(back.project)).toEqual(stable(p));
    expect(back.project.entries[0].text).toBe(p.entries[0].text);
  });

  it("a comma, a semicolon and a colon", () => {
    for (const mark of [",", ";", ":"]) {
      const p = project([para(t(`One${mark}`), m("a"), t(" two."))], [cite("a")]);
      const { apa, back } = roundTrip(p);
      expect(read(blocksOf(apa.project)[0])).toBe(`One [a]${mark} two.`);
      expect(stable(back.project)).toEqual(stable(p));
    }
  });

  it("a bold full stop keeps its own formatting", () => {
    const p = project([para(t("Tide pools matter"), t(".", ["bold"]), m("a"))], [cite("a")]);
    const { apa, back } = roundTrip(p);
    expect(blocksOf(apa.project)[0].content).toEqual([t("Tide pools matter "), m("a"), t(".", ["bold"])]);
    canonical(apa.project);
    expect(stable(back.project)).toEqual(stable(p));
  });

  it("a closing quote mark stays and the full stop or comma hops over it", () => {
    for (const [text, out] of [['she said."', 'she said" [a].'], ["she said.”", "she said” [a]."], ['she said,"', 'she said" [a],']]) {
      const p = project([para(t(text), m("a"))], [cite("a")]);
      const { apa, back } = roundTrip(p);
      expect(read(blocksOf(apa.project)[0])).toBe(out);
      expect(flags(apa.project).a).toMatchObject({ quote: text.at(-1), space: true });
      expect(stable(back.project)).toEqual(stable(p));
    }
  });

  it("a cluster of two moves as one, keeping the order and the space between the marks", () => {
    const p = project([para(t("Kelp shelters fish."), m("a"), m("b")), para(t("Again."), m("c"), t(" "), m("d"))], [cite("a"), cite("b"), cite("c"), cite("d")]);
    const { apa, back } = roundTrip(p);
    expect(apa.moved).toBe(2);
    expect(read(blocksOf(apa.project)[0])).toBe("Kelp shelters fish [a][b].");
    expect(read(blocksOf(apa.project)[1])).toBe("Again [c] [d].");
    expect(flags(apa.project).a).toEqual({ punctuation: ".", space: true, marks: 2 });
    expect(stable(back.project)).toEqual(stable(p));
  });

  it("no space is added after a space that was already there", () => {
    const p = project([para(t("Odd spacing ."), m("a"))], [cite("a")]);
    const { apa, back } = roundTrip(p);
    expect(read(blocksOf(apa.project)[0])).toBe("Odd spacing [a].");
    expect(flags(apa.project).a).toEqual({ punctuation: ".", marks: 1 });
    expect(stable(back.project)).toEqual(stable(p));
  });

  it("every entry that holds a document: sections and fragments, nested blocks such as list items", () => {
    const list: JSONContent = { type: "bulletList", content: [{ type: "listItem", content: [para(t("Listed."), m("b"))] }] };
    const p = project([para(t("One."), m("a"))], [cite("a"), cite("b")], [[list]]);
    const { apa, back } = roundTrip(p);
    expect(apa.moved).toBe(2);
    expect(read(apa.project.entries[1].content.content![0].content![0].content![0])).toBe("Listed [b].");
    expect(stable(back.project)).toEqual(stable(p));
  });

  it("an attached comment in a moved section stays attached", () => {
    const p = project([para(t("Tide pools matter."), m("a"), t(" Kelp grows fast."))], [cite("a")]);
    const comment: Annotation = { id: "c1", entryId: p.entries[0].id, quote: "Kelp grows", text: "Check", resolved: false, createdAt: "2026-12-11T00:00:00Z", kind: "comment",
      anchor: createCommentAnchor(schema.nodeFromJSON(p.entries[0].content), 21, 31, 0)! };
    const { apa } = roundTrip({ ...p, annotations: [comment] });
    expect(apa.project.annotations![0].anchor).toMatchObject({ status: "attached", from: 22, to: 32 });
    expect(apa.project.annotations![0].anchor?.entryRevision).toBe(apa.project.entries[0].contentRevision);
  });

  it("every comment holding a letter keeps its own words there and back, never jumping to another sentence", () => {
    const pages: JSONContent[][] = [
      [para(t("Tide pools matter."), m("a"), t(" Next.")), para(t("Ducks matter.")), para(t("“Kelp grows.” Fish, too."))],
      [para(t("Seas rise,"), m("a"), t(" and seas fall."), m("b")), para(t("Seas rise, and seas fall."))],
      [para(t("He said “seas rise.”"), m("a"), t(" So seas rise.”"))],
    ];
    const bare = (d: ReturnType<typeof schema.nodeFromJSON>, a = 0, b = d.content.size) => {
      const out: number[] = [];
      let k = 0;
      d.descendants((n, pos) => {
        if (!n.isText) return;
        for (let i = 0; i < n.text!.length; i++) {
          if (!/[\s.,;:"”]/u.test(n.text![i])) {
            if (pos + i >= a && pos + i < b) out.push(k);
            k++;
          }
        }
      });
      return out.join();
    };
    const stamp = "2026-12-22T12:00:00.000Z";
    for (const blocks of pages) {
      const notes = JSON.stringify(blocks).includes('"b"') ? [cite("a"), cite("b")] : [cite("a")];
      const p = project(blocks, notes);
      const doc = schema.nodeFromJSON(p.entries[0].content);
      const spans: [number, number][] = [];
      for (let a = 1; a < doc.content.size; a++) {
        for (let b = a + 1; b <= doc.content.size; b++) {
          if (bare(doc, a, b) && createCommentAnchor(doc, a, b, 0)) spans.push([a, b]);
        }
      }
      p.annotations = spans.map(([a, b], i): Annotation => ({
        id: `${String(i).padStart(8, "0")}-1111-4111-8111-111111111111`,
        entryId: p.entries[0].id,
        quote: doc.textBetween(a, b, "\n"),
        text: "n",
        resolved: false,
        createdAt: stamp,
        kind: "comment",
        anchor: createCommentAnchor(doc, a, b, 0)!,
      }));
      const apaMove = switchMove(p, "apa");
      expect(apaMove.moved).toBeGreaterThan(0);
      const apa = withCommentRevisions(p, apaMove.project);
      const backMove = switchMove(apa, "chicago");
      expect(backMove.moved).toBeGreaterThan(0);
      const back = withCommentRevisions(apa, backMove.project);
      for (const q of [apa, back]) {
        const d = schema.nodeFromJSON(q.entries[0].content);
        q.annotations!.forEach((c, i) => {
          expect(c.anchor?.status).toBe("attached");
          expect(c.anchor?.entryRevision).toBe(q.entries[0].contentRevision);
          expect(resolveCommentAnchor(c, d)).toBeTruthy();
          expect(bare(d, c.anchor!.from, c.anchor!.to)).toBe(bare(doc, spans[i][0], spans[i][1]));
        });
      }
    }
  });
});

describe("what does not move", () => {
  const stays = (blocks: JSONContent[], footnotes: Footnote[] = [cite("a"), cite("b")]) => {
    const p = project(blocks, footnotes);
    const apa = switchMove(p, "apa");
    expect(apa.moved).toBe(0);
    expect(apa.project).toBe(p);
  };
  it("a question mark or an exclamation mark", () => stays([para(t("Why?"), m("a")), para(t("Look!"), m("b"))]));
  it("an ellipsis: three dots, the one-character ellipsis, spaced dots", () => {
    stays([para(t("And so..."), m("a"))]);
    stays([para(t("And so…."), m("a"))]);
    stays([para(t("And so . . ."), m("a"))]);
  });
  it("a full stop that ends an abbreviation or an initial", () => {
    for (const text of ["Okafor et al.", "and so on, etc.", "for e.g.", "that is, i.e.", "see p.", "see pp.", "Smith, ed.", "two eds.", "vol.", "no.", "No.", "the U.S.", "by J.", "vitamin C."])
      stays([para(t(text), m("a"))]);
  });
  it("but a word that only ends like one does move", () => {
    for (const text of ["It finished.", "At the casino.", "A step."]) {
      const p = project([para(t(text), m("a"))], [cite("a")]);
      expect(switchMove(p, "apa").moved).toBe(1);
    }
  });
  it("anything inside a block quote", () => stays([{ type: "blockquote", content: [para(t("Quoted words."), m("a"))] }]));
  it("a cluster that holds a numbered note (a note with words) or a narrative citation", () => {
    stays([para(t("Mixed."), m("a"), m("b"))], [cite("a"), cite("b", { text: "See also." })]);
    stays([para(t("Okafor."), m("a"))], [cite("a", { narrative: true }), cite("b")]);
    stays([para(t("Free."), m("a"))], [{ id: "a", text: "Only words." }]);
  });
  it("a citation whose source is gone, or a mark with no note", () => {
    stays([para(t("Gone."), m("a"))], [cite("a", { sourceId: "deleted" })]);
    stays([para(t("Nothing."), m("zz"))]);
  });
  it("a note used by more than one mark", () => stays([para(t("Once."), m("a")), para(t("Twice."), m("a"))]));
  it("a mark at the start of a block, after a space, after a line break, or after a lone full stop", () => {
    stays([para(m("a"), t(" text."))]);
    stays([para(t("Spaced. "), m("a"))]);
    stays([para(t("Line."), { type: "hardBreak" }, m("a"))]);
    stays([para(t("."), m("a"))]);
  });
  it("a semicolon or colon before a quote mark", () => stays([para(t('he said;"'), m("a")), para(t('he said:"'), m("b"))]));
  it("a project with nothing to move comes back as the very same object", () => {
    const p = project([para(t("No citations here."))], []);
    expect(switchMove(p, "apa").project).toBe(p);
    expect(switchMove(p, "chicago").project).toBe(p);
    const bare = { ...p, research: undefined };
    expect(switchMove(bare, "apa").project).toBe(bare);
  });
});

describe("APA -> Chicago moves back only what the switch moved and is still in place", () => {
  it("a citation added under APA (no record) stays put", () => {
    const p = project([para(t("Tide pools matter."), m("a")), para(t("New words "), m("b"), t("."))], [cite("a"), cite("b")]);
    const apa = switchMove(p, "apa").project;
    const back = switchMove(apa, "chicago");
    expect(back.moved).toBe(1);
    expect(read(blocksOf(back.project)[0])).toBe("Tide pools matter.[a]");
    expect(read(blocksOf(back.project)[1])).toBe("New words [b].");
    expect(flags(back.project)).toEqual({});
  });

  it("a moved citation the writer edited around stays where it is and loses its record", () => {
    const p = project([para(t("Tide pools matter."), m("a"))], [cite("a")]);
    const apa = switchMove(p, "apa").project;
    const edited = { ...apa, entries: apa.entries.map((e, i) => (i ? e : { ...e, content: { type: "doc", content: [para(t("Tide pools matter "), m("a"), t("!"))] } })) };
    const back = switchMove(edited, "chicago");
    expect(back.moved).toBe(0);
    expect(read(blocksOf(back.project)[0])).toBe("Tide pools matter [a]!");
    expect(flags(back.project)).toEqual({});
  });

  it("a new citation put into a moved cluster: the cluster stays and the records go", () => {
    const p = project([para(t("Kelp."), m("a"))], [cite("a"), cite("b")]);
    const apa = switchMove(p, "apa").project;
    const grown = { ...apa, entries: apa.entries.map((e, i) => (i ? e : { ...e, content: { type: "doc", content: [para(t("Kelp "), m("a"), t(" "), m("b"), t("."))] } })) };
    const back = switchMove(grown, "chicago");
    expect(back.moved).toBe(0);
    expect(read(blocksOf(back.project)[0])).toBe("Kelp [a] [b].");
    expect(flags(back.project)).toEqual({});
  });

  it("the added space already deleted by the writer: the punctuation still goes back", () => {
    const p = project([para(t("Tide pools matter."), m("a"))], [cite("a")]);
    const apa = switchMove(p, "apa").project;
    const edited = { ...apa, entries: apa.entries.map((e, i) => (i ? e : { ...e, content: { type: "doc", content: [para(t("Tide pools matter"), m("a"), t("."))] } })) };
    expect(read(blocksOf(switchMove(edited, "chicago").project)[0])).toBe("Tide pools matter.[a]");
  });

  it("a record that is not well formed is cleared and nothing moves", () => {
    const p = project([para(t("Words "), m("a"), t("."))], [cite("a", { apaMove: { punctuation: "!" as never, marks: 1 } })]);
    const back = switchMove(p, "chicago");
    expect(back.moved).toBe(0);
    expect(read(blocksOf(back.project)[0])).toBe("Words [a].");
    expect(flags(back.project)).toEqual({});
  });

  it("switching to APA drops a record left over from before; only this switch's records are kept", () => {
    const p = project([para(t("Stays here!"), m("a"))], [cite("a", { apaMove: { punctuation: ".", marks: 1 } })]);
    const apa = switchMove(p, "apa");
    expect(apa.moved).toBe(0);
    expect(flags(apa.project)).toEqual({});
  });
});

describe("citations in a code block", () => {
  it("cannot exist: the code block holds text only, so the move has nothing to find there", () => {
    const code = schema.nodes.codeBlock;
    expect(code.spec.content).toBe("text*");
    expect(code.contentMatch.matchType(schema.nodes.footnoteReference)).toBeNull();
    expect(() => schema.nodeFromJSON({ type: "codeBlock", content: [t("x."), m("f1")] }).check()).toThrow();
  });
});
