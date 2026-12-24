// The tint on commented words, in comment view only (C7). Decorations: never saved, never exported.
// An editor holds where each comment's words are now. Typing moves them; they are read again from the saved
// comments only on the meta "refresh" (SectionBody sends it).
import { Extension } from "@tiptap/core";
import { NodeSelection, Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { mapPieces, putBack } from "../editor/commentMapping";
import type { SectionPorts } from "../editor/useSectionEditor";
import type { Annotation } from "../model";
import { focusMode } from "../settings/defs/writing";
import { readSetting } from "../settings/store";
import { commentSpansFor } from "./commentSpans";
import { draftAnchorIn, getCommentView, selectComment } from "./commentViewStore";
import "./highlights.css";

type Mark = { id: string; from: number; to: number; ticked: boolean };

export const commentHighlightsKey = new PluginKey<Mark[]>("commentHighlights");

/** Marks carried through a change; one whose words are all gone is dropped. */
function carry(marks: Mark[], tr: Transaction): Mark[] {
  if (!tr.docChanged) return marks;
  const back = putBack(tr);
  return marks.flatMap((mark) => {
    const left = mapPieces(mark, tr.mapping, back);
    return "lost" in left ? [] : [{ ...mark, from: left[0].from, to: left[left.length - 1].to }];
  });
}

const list = (marks: Mark[]) => marks.map((m) => `${m.id} ${m.from} ${m.to} ${m.ticked}`).sort().join();
/** The same list for what the project has saved. */
const saved = (annotations: Annotation[] | undefined, entryId: string) =>
  list((annotations ?? []).flatMap((a) =>
    a.entryId === entryId && a.quote && a.anchor?.status === "attached"
      ? [{ id: a.id, from: a.anchor.from, to: a.anchor.to, ticked: !!a.resolved }]
      : []));

/** True when the saved comments say something else than what the editor holds. Typing alone never does. */
export function highlightsBehind(state: EditorState, annotations: Annotation[] | undefined, entryId: string): boolean {
  const draft = getCommentView().draft?.id; // the draft's words are among the marks, and nothing of it is saved
  return list((commentHighlightsKey.getState(state) ?? []).filter((m) => m.id !== draft)) !== saved(annotations, entryId);
}

export const CommentHighlights = Extension.create<{ ports: () => SectionPorts }>({
  name: "commentHighlights",
  addProseMirrorPlugins() {
    const { options } = this;
    let focused = false; // Focus mode, as of the last read: not looked up at every draw
    const read = (state: EditorState): Mark[] => {
      focused = readSetting(focusMode);
      const { actionCtxRef, itemRef } = options.ports();
      const annotations = actionCtxRef.current?.project?.annotations;
      const { id, contentRevision = 0 } = itemRef.current;
      const ticked = new Set(annotations?.filter((a) => a.resolved).map((a) => a.id));
      const marks = commentSpansFor(annotations, id, state.doc, contentRevision).flatMap((s) =>
        s.state === "attached" ? [{ id: s.id, from: s.from, to: s.to, ticked: ticked.has(s.id) }] : []);
      // The words of a comment being written are marked too, so the writer sees what it is about (C13).
      const { draft } = getCommentView();
      const words = draft?.entryId === id ? draftAnchorIn(draft, state.doc) : null;
      return words ? [...marks, { id: draft!.id, from: words.from, to: words.to, ticked: false }] : marks;
    };
    /** The marks on the page now. Focus mode leaves the chosen one and the draft's: asked for is asked for. */
    const shown = (state: EditorState): Mark[] => {
      const { on, showResolved, selectedId, draft } = getCommentView();
      if (!on) return [];
      return (commentHighlightsKey.getState(state) ?? []).filter((m) =>
        m.id === draft?.id || ((!focused || m.id === selectedId) && (showResolved || !m.ticked)));
    };
    return [new Plugin<Mark[]>({
      key: commentHighlightsKey,
      state: {
        init: (_, state) => read(state),
        apply: (tr, marks, _old, state) => (tr.getMeta(commentHighlightsKey) === "refresh" ? read(state) : carry(marks, tr)),
      },
      props: {
        decorations(state) {
          const { selectedId, draft } = getCommentView();
          return DecorationSet.create(state.doc, shown(state).map((m) => Decoration.inline(m.from, m.to, {
            class: "comment-hl" + (m.id === draft?.id ? " comment-hl-selected comment-hl-draft" : m.id === selectedId ? " comment-hl-selected" : "")
              + (m.ticked ? " comment-hl-resolved" : ""),
            "data-comment-id": m.id,
          })));
        },
        // Escape in the text un-chooses the comment, and does no more. One that somebody else used first never
        // gets here; a picture that is selected keeps its own.
        handleKeyDown(view, event) {
          const { on, selectedId } = getCommentView();
          if (event.key !== "Escape" || event.isComposing || !on || !selectedId || view.state.selection instanceof NodeSelection) return false;
          selectComment(null);
          return true;
        },
        handleClick(view, _pos, event) {
          const mark = (event.target as Element).closest?.(".comment-hl");
          if (mark) {
            // Where comments overlap, the shortest one under the click. Every piece on the page has one set of comments.
            const at = view.posAtDOM(mark, 0);
            const draft = getCommentView().draft?.id;
            const under = shown(view.state).filter((m) => m.id !== draft && m.from <= at && at < m.to).sort((a, b) => a.to - a.from - (b.to - b.from));
            if (under.length) selectComment(under[0].id);
          }
          return false; // the caret still lands
        },
      },
    })];
  },
});
