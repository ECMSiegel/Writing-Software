import { useSyncExternalStore } from "react";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { createCommentAnchor, mapCommentAnchors } from "../editor/commentAnchors";
import { forget } from "../editor/commentMemory";
import { now, type Annotation, type CommentAnchor } from "../model";

/** An unsaved comment, bound to its section (K8.2). */
export type CommentDraft = Annotation & { projectId: string };
export type CommentView = {
  on: boolean;
  selectedId: string | null;
  draft: CommentDraft | null;
  showResolved: boolean;
  /** The card "From deleted sections" is unfolded. */
  deletedOpen: boolean;
  cardsMode: "off" | "wide" | "slim" | "single";
  hereCount: number;
};

// Memory only, the same for every project. A draft's words are remembered (C1) under their own key, never the
// project's alone: the saved comments of a section are carried at other revisions and would drop them.
const memoryKey = (d: CommentDraft) => "draft:" + d.projectId;
const forgetDraft = (d: CommentDraft | null) => d && forget(memoryKey(d), d.entryId, d.id);

let state: CommentView = { on: false, selectedId: null, draft: null, showResolved: false, deletedOpen: false, cardsMode: "off", hereCount: 0 };
let shown: string | null = null; // the project the selection belongs to
const listeners = new Set<() => void>();
const seen = new WeakSet<Transaction>();

function set(patch: Partial<CommentView>) {
  if ((Object.keys(patch) as (keyof CommentView)[]).every((k) => Object.is(state[k], patch[k]))) return;
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

export const getCommentView = (): CommentView => state;
export const useCommentView = (): CommentView => useSyncExternalStore(subscribe, getCommentView, getCommentView);

export const setCommentView = (on: boolean) => set({ on });
export const selectComment = (id: string | null) => set({ selectedId: id });
export const setShowResolved = (showResolved: boolean) => set({ showResolved });
export const setDeletedOpen = (deletedOpen: boolean) => set({ deletedOpen });
export const setCardsMode = (cardsMode: CommentView["cardsMode"]) => set({ cardsMode });
export const setHereCount = (hereCount: number) => set({ hereCount });

export function beginDraft(d: { projectId: string; entryId: string; quote: string; anchor: CommentAnchor }) {
  forgetDraft(state.draft);
  const { projectId, entryId, quote, anchor } = d;
  set({ draft: { id: crypto.randomUUID(), projectId, entryId, quote, anchor, text: "", resolved: false, createdAt: now(), kind: "comment" } });
}

export function setDraftText(text: string) {
  if (state.draft) set({ draft: { ...state.draft, text } });
}

/** New words for the draft; its text stays. */
export function setDraftPlace(d: { entryId: string; quote: string; anchor: CommentAnchor }) {
  if (!state.draft) return;
  forgetDraft(state.draft);
  set({ draft: { ...state.draft, ...d } });
}

export function endDraft() {
  forgetDraft(state.draft);
  set({ draft: null });
}

/** Carries the draft's words through a change of its section, as a saved comment is carried. Once per transaction. */
export function carryDraft(entryId: string, transaction: Transaction) {
  const draft = state.draft;
  if (!draft || draft.entryId !== entryId || !transaction.docChanged || seen.has(transaction)) return;
  seen.add(transaction);
  const [next] = mapCommentAnchors([draft], entryId, transaction, draft.anchor!.entryRevision + 1, undefined, memoryKey(draft));
  set({ draft: next as CommentDraft });
}

/** The draft's anchor only while its own words stand at its own spot. It never searches the section. */
export function draftAnchorIn(draft: CommentDraft, doc: ProseMirrorNode): CommentAnchor | null {
  const { anchor, quote } = draft;
  if (!anchor || anchor.status !== "attached" || anchor.lost) return null;
  const here = createCommentAnchor(doc, anchor.from, anchor.to, anchor.entryRevision);
  const ok = here && doc.textBetween(anchor.from, anchor.to, "\n") === quote && here.prefix === anchor.prefix && here.suffix === anchor.suffix;
  return ok ? anchor : null;
}

/** `projectId` is now the project on screen: a selection or draft of any other project is dropped. */
export function clearForProject(projectId: string) {
  const other = shown !== projectId;
  shown = projectId;
  if (state.draft && state.draft.projectId !== projectId) endDraft();
  if (other) set({ selectedId: null });
}

// For specs: only when the page asked for it before it loaded (as `__saveGate` is).
if (typeof window !== "undefined" && (window as { __COMMENT_VIEW_TEST__?: unknown }).__COMMENT_VIEW_TEST__)
  (window as { __commentView?: unknown }).__commentView = {
    get: getCommentView, setOn: setCommentView, select: selectComment, setShowResolved, beginDraft,
  };
