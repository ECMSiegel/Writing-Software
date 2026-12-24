import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import { EditorState, type Transaction } from "@tiptap/pm/state";
import { newProject, type Annotation, type Project } from "../model";
import { applyRestorePatch } from "../organization/revisionDiff";
import { createCommentAnchor, resolveCommentAnchor, withCommentRevisions } from "./commentAnchors";
import { documentExtensions } from "./extensions";

// C3: random edits, passage and version restores, Append fragment and Delete footnote. The text is made of two letters
// and spaces, so equal stretches are everywhere; a shadow copy gives every letter its own number, and a comment must
// never begin or end on a letter that was not its own.

const schema = getSchema(documentExtensions());
type Letter = { ch: string; id: number }; // ch "" is a footnote marker
type Page = Letter[][];

function random(seed: number) {
  return (below: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % below;
  };
}

const paragraphJSON = (letters: Letter[]) => ({
  type: "paragraph",
  content: letters.reduce<object[]>((out, { ch, id }) => {
    const last = out.at(-1) as { type: string; text?: string } | undefined;
    if (!ch) out.push({ type: "footnoteReference", attrs: { id: "n" + id } });
    else if (last?.type === "text") last.text += ch;
    else out.push({ type: "text", text: ch });
    return out;
  }, []),
});
const content = (page: Page) => schema.nodeFromJSON({ type: "doc", content: page.map(paragraphJSON) }).toJSON();
const start = (page: Page, k: number) => page.slice(0, k).reduce((sum, p) => sum + p.length + 2, 0);
/** The letter at each position of the document. */
const places = (page: Page) => new Map(page.flatMap((p, k) => p.map((letter, i) => [start(page, k) + 1 + i, letter] as const)));

describe("C3: comments through random restores and other changes without a transaction", () => {
  it("never stand on letters that are not theirs", () => {
    let kept = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const next = random(seed);
      let id = 0;
      const letters = () => Array.from({ length: 3 + next(8) }, () => ({ ch: "ab "[next(3)], id: ++id }));
      let page: Page = [letters(), letters()];
      let project: Project = { ...newProject("Random"), id: "random-" + seed, revision: 1 };
      project.entries = [{ ...project.entries[0], contentRevision: 0, content: content(page) }];
      project.annotations = [];
      project.research = { sources: [], notes: [], footnotes: [] };
      let own = new Map<string, Set<number>>();
      let version = { project, page, own };
      const trail: string[] = [];
      const doc = () => schema.nodeFromJSON(project.entries[0].content);
      const entryId = project.entries[0].id;

      const check = () => {
        const at = places(page);
        for (const a of project.annotations!) {
          if (a.anchor!.status !== "attached") continue;
          const why = `seed ${seed}, ${trail.join(" | ")}`;
          expect(resolveCommentAnchor(a, doc()), why).not.toBeNull();
          expect(a.anchor!.entryRevision, why).toBe(project.entries[0].contentRevision);
          const mine = own.get(a.id)!;
          const under = [...at].filter(([pos]) => pos >= a.anchor!.from && pos < a.anchor!.to).map(([, letter]) => letter).filter((l) => l.ch.trim());
          if (under.length) expect([mine.has(under[0].id), mine.has(under.at(-1)!.id)], why).toEqual([true, true]);
        }
      };
      const save = (after: Page, transaction?: Transaction) => {
        const entry = { ...project.entries[0], content: transaction ? transaction.doc.toJSON() : content(after) };
        const before = new Set(project.annotations!.filter((a) => a.anchor!.status === "attached").map((a) => a.id));
        project = withCommentRevisions(project, { ...project, entries: [entry] }, transaction && { entryId, transaction });
        page = after;
        if (!transaction) return;
        // Words typed inside a comment are its own (C1), and what C2 brings back to it by typing is C2's to judge.
        const at = places(page);
        for (const a of project.annotations!) {
          if (a.anchor!.status !== "attached") continue;
          const mine = own.get(a.id)!;
          const added = id;
          for (const [pos, letter] of at)
            if (pos >= a.anchor!.from && pos < a.anchor!.to && (!before.has(a.id) || letter.id === added)) mine.add(letter.id);
        }
      };
      /** One insert or delete inside paragraph `k`, as the editor makes it. */
      const edit = (k: number) => {
        const tr = EditorState.create({ doc: doc() }).tr;
        const after = page.map((p) => [...p]);
        const i = next(after[k].length + 1);
        if (next(2) && after[k].length > 2) {
          const n = 1 + next(Math.min(4, after[k].length - i) || 1);
          if (i + n > after[k].length) return;
          after[k].splice(i, n);
          tr.delete(start(page, k) + 1 + i, start(page, k) + 1 + i + n);
          trail.push(`delete ${k}:${i}+${n}`);
        } else {
          const ch = "ab "[next(3)];
          after[k].splice(i, 0, { ch, id: ++id });
          tr.insertText(ch, start(page, k) + 1 + i);
          trail.push(`type "${ch}" ${k}:${i}`);
        }
        save(after, tr);
      };

      for (let step = 0; step < 14; step++) {
        const k = next(page.length);
        const op = next(8);
        if (op < 2 && page[k].length > 1) {
          const i = next(page[k].length - 1), n = 1 + next(Math.min(5, page[k].length - i));
          const from = start(page, k) + 1 + i;
          const quote = doc().textBetween(from, from + n, "\n");
          if (!quote.trim()) continue;
          const comment: Annotation = { id: "c" + step, entryId, quote, text: "", resolved: false, createdAt: "now", kind: "comment",
            anchor: createCommentAnchor(doc(), from, from + n, project.entries[0].contentRevision!)! };
          project = { ...project, annotations: [...project.annotations!, comment] };
          own.set(comment.id, new Set(page[k].slice(i, i + n).map((l) => l.id)));
          trail.push(`comment ${k}:${i}+${n}`);
        } else if (op === 2) edit(k);
        else if (op === 3) {
          // Restore a passage one edit old.
          const old = page[k];
          edit(k);
          const from = start(page, k), to = from + page[k].length + 2;
          if (!old.length) continue;
          const restored = applyRestorePatch(project, { entryId, expectedProjectRevision: project.revision,
            expectedContentHash: JSON.stringify(project.entries[0].content), from, to, slice: [schema.nodeFromJSON(paragraphJSON(old)).toJSON()] });
          project = withCommentRevisions(project, restored);
          page = page.map((p, i) => (i === k ? old : p));
          trail.push("restore passage " + k);
          kept += project.annotations!.filter((a) => a.anchor!.status === "attached").length;
        } else if (op === 4) {
          if (next(2)) version = { project, page, own: new Map([...own].map(([key, ids]) => [key, new Set(ids)])) };
          else {
            project = withCommentRevisions(project, structuredClone(version.project));
            page = version.page;
            own = new Map([...version.own].map(([key, ids]) => [key, new Set(ids)]));
            trail.push("restore version");
            kept += project.annotations!.filter((a) => a.anchor!.status === "attached").length;
          }
        } else if (op === 5) {
          // Append fragment: sometimes a copy of the last paragraph, the hardest to tell apart.
          if (page.length > 4) continue;
          save([...page, next(3) ? letters() : page.at(-1)!.filter((l) => l.ch).map((l) => ({ ch: l.ch, id: ++id }))]);
          trail.push("append");
        } else if (op === 6) {
          const i = next(page[k].length + 1);
          const tr = EditorState.create({ doc: doc() }).tr.insert(start(page, k) + 1 + i, schema.nodes.footnoteReference.create({ id: "n" + ++id }));
          project.research!.footnotes.push({ id: "n" + id, text: "" }); // the passage restore asks for it
          save(page.map((p, j) => (j === k ? [...p.slice(0, i), { ch: "", id }, ...p.slice(i)] : p)), tr);
          trail.push(`footnote ${k}:${i}`);
        } else {
          const marker = page[k].findIndex((l) => !l.ch);
          if (marker < 0) continue;
          save(page.map((p, j) => (j === k ? p.filter((_, i) => i !== marker) : p)));
          trail.push("delete footnote " + k);
          kept += project.annotations!.filter((a) => a.anchor!.status === "attached").length;
        }
        expect(doc().eq(schema.nodeFromJSON(content(page))), `seed ${seed}, ${trail.join(" | ")}`).toBe(true);
        check();
        // The next letter typed lets go of a comment whose stamp is wrong.
        edit(next(page.length));
        check();
      }
    }
    expect(kept).toBeGreaterThan(300);
  }, 50_000);
});
