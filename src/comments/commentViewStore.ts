import { useSyncExternalStore } from "react";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { mapCommentAnchors, resolveCommentAnchor } from "../editor/commentAnchors";
import { forget } from "../editor/commentMemory";
import { now, type Annotation, type CommentAnchor, type Project } from "../model";

/** An unsaved comment, bound to its section (K8.2). */
export type CommentDraft = Annotation & { projectId: string };
export type CommentView = {
  on: boolean;
  selectedId: string | null;
  draft: CommentDraft | null;
  /** What is typed in saved comments that are open for Edit, by comment: kept here for the same reason as the draft's
   *  text. Null: open, and nothing typed yet. */
  edits: Record<string, string | null>;
  showResolved: boolean;
  /** The card "From deleted sections" is unfolded. */
  deletedOpen: boolean;
  cardsMode: "off" | "wide" | "slim" | "single";
  hereCount: number;
  /** A command asks for this comment's card to take the keyboard, once it is drawn (C13). A new object each time. */
  ask: { id: string } | null;
};

// Memory only, the same for every project. A draft's words are remembered (C1) under their own key, never the
// project's alone: the saved comments of a section are carried at other revisions and would drop them.
const memoryKey = (d: CommentDraft) => "draft:" + d.projectId;
const forgetDraft = (d: CommentDraft | null) => d && forget(memoryKey(d), d.entryId, d.id);

let state: CommentView = { on: false, selectedId: null, draft: null, edits: {}, showResolved: false, deletedOpen: false, cardsMode: "off", hereCount: 0, ask: null };
let shown: string | null = null; // the project the selection belongs to
/** What is typed in the cards of the projects that are not on screen. */
const away = new Map<string, Pick<CommentView, "draft" | "edits">>();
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
/** Another choice, or none, also takes back what a command asked for: a card nobody waits for takes no keyboard. */
export const selectComment = (id: string | null) => set({ selectedId: id, ask: null });
export const setShowResolved = (showResolved: boolean) => set({ showResolved });
export const setDeletedOpen = (deletedOpen: boolean) => set({ deletedOpen });
export const setCardsMode = (cardsMode: CommentView["cardsMode"]) => set({ cardsMode });
export const setHereCount = (hereCount: number) => set({ hereCount });
export const askFocus = (id: string | null) => set({ ask: id ? { id } : null });

export function beginDraft(d: { projectId: string; entryId: string; quote: string; anchor: CommentAnchor }) {
  forgetDraft(state.draft);
  const { projectId, entryId, quote, anchor } = d;
  set({ draft: { id: crypto.randomUUID(), projectId, entryId, quote, anchor, text: "", resolved: false, createdAt: now(), kind: "comment" } });
}

export function setDraftText(text: string) {
  if (state.draft) set({ draft: { ...state.draft, text } });
}

/** What the open Edit of `id` holds; undefined: none is open. An id comes from a file, and `constructor` is a name
 *  every object has: only the edits' own keys count. */
export const editOf = (edits: CommentView["edits"], id: string): string | null | undefined => (Object.hasOwn(edits, id) ? edits[id] : undefined);

/** Each comment that has been open for Edit, as it last stood: a restore or an Undo can take it away, and what was
 *  typed in it must not go with it (K8.2). */
const stood = new Map<string, Annotation>();
const stoodKey = (projectId: string, id: string) => projectId + "\n" + id;

export function keepAsItStands(projectId: string, comments: Annotation[] | undefined) {
  for (const c of comments ?? []) if (editOf(state.edits, c.id) !== undefined) stood.set(stoodKey(projectId, c.id), c);
}

/** The comments the project no longer has that are still open for Edit with something typed in. */
export function takenAway(projectId: string, comments: Annotation[] | undefined, edits = state.edits): Annotation[] {
  const there = new Set(comments?.map((c) => c.id));
  return Object.entries(edits).flatMap(([id, text]) => {
    const was = stood.get(stoodKey(projectId, id));
    return was && text !== null && !there.has(id) ? [was] : [];
  });
}

/** Opens a saved comment for Edit (null), or keeps what is typed in it; undefined closes it. */
export function setEdit(id: string, text: string | null | undefined) {
  const { [id]: _was, ...others } = state.edits;
  set({ edits: text === undefined ? others : { ...others, [id]: text } });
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
  return !draft.anchor?.lost && resolveCommentAnchor(draft, doc) ? draft.anchor! : null;
}

/** `projectId` is now the project on screen: nothing is chosen, and what is typed waits with its own project. */
export function clearForProject(projectId: string) {
  if (shown === projectId) return;
  away.set(shown ?? projectId, { draft: state.draft, edits: state.edits });
  shown = projectId;
  set({ selectedId: null, ask: null, draft: null, edits: {}, ...away.get(projectId) });
}

/** What is typed in the cards, by project. What is kept for the one on screen has been given back to it: out of date. */
const everywhere = () => new Map([...away, [shown ?? "", state]]);
const drafted = ({ draft }: Pick<CommentView, "draft">) => !!draft?.text.trim();
const typedIn = (cards: Pick<CommentView, "draft" | "edits">) => drafted(cards) || Object.values(cards.edits).some((text) => text !== null);

/** Whether any card of any project holds typed words, asked of nothing stored: for a page that is just being left. */
export const hasTypedComment = (): boolean => [...everywhere().values()].some(typedIn);

/**
 * The title of a project with words typed into a card that Save has not taken: a page that goes away loses them.
 * `stored` reads a project; words for one that is gone are nobody's any more.
 */
export async function typedCommentIn(stored: (projectId: string) => Promise<Project | null>): Promise<string | undefined> {
  for (const [id, cards] of everywhere()) {
    if (!typedIn(cards)) continue;
    const { edits } = cards;
    const project = await stored(id);
    if (project && (drafted(cards)
      || project.annotations?.some((a) => (editOf(edits, a.id) ?? a.text) !== a.text)
      || takenAway(id, project.annotations, edits).some((was) => edits[was.id] !== was.text))) return project.title;
  }
}

// For specs: only when the page asked for it before it loaded (as `__saveGate` is).
if (typeof window !== "undefined" && (window as { __COMMENT_VIEW_TEST__?: unknown }).__COMMENT_VIEW_TEST__)
  (window as { __commentView?: unknown }).__commentView = {
    get: getCommentView, setOn: setCommentView, select: selectComment, setShowResolved, beginDraft,
  };
