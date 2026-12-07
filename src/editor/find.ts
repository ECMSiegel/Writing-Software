import { Extension } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { closeHistory } from "@tiptap/pm/history";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export type FindMatch = { from: number; to: number };
export type FindState = {
  query: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  matches: FindMatch[];
  /** Index into matches; -1 when there are none. */
  current: number;
  /** Whether the find bar is showing. */
  open: boolean;
  /** Whether the replace row shows. */
  replace: boolean;
  /** The text the replace row will put in. */
  replacement: string;
  /** Counts up on every openFind, so the bar can take focus again when it is already showing. */
  nonce: number;
};

export const findKey = new PluginKey<FindState>("find");

const EMPTY: FindState = { query: "", caseSensitive: false, wholeWord: false, matches: [], current: -1, open: false, replace: false, replacement: "", nonce: 0 };
// Stands in for a footnote, citation or other non-text inline node, so a match can never span one.
const LEAF = "\n";
const WORD = /[\p{L}\p{N}_]/u;

/** Every match in the document. A match lies inside one text block and may span marks, never a non-text node. */
export function findMatches(doc: ProseMirrorNode, query: string, caseSensitive: boolean, wholeWord: boolean): FindMatch[] {
  if (!query || query.includes(LEAF)) return [];
  const needle = caseSensitive ? query : query.toLowerCase();
  const found: FindMatch[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let text = "";
    const starts: number[] = [];
    node.forEach((child, offset) => {
      const part = child.isText ? child.text ?? "" : LEAF;
      for (let i = 0; i < part.length; i++) starts.push(pos + 1 + offset + (child.isText ? i : 0));
      text += part;
    });
    const haystack = caseSensitive ? text : text.toLowerCase();
    if (haystack.length !== text.length) return false; // a case change that moves offsets: skip rather than mis-place
    let at = haystack.indexOf(needle);
    while (at !== -1) {
      const end = at + needle.length;
      const okStart = !wholeWord || at === 0 || !WORD.test(text[at - 1]) || !WORD.test(text[at]);
      const okEnd = !wholeWord || end === text.length || !WORD.test(text[end]) || !WORD.test(text[end - 1]);
      if (okStart && okEnd) found.push({ from: starts[at], to: starts[end - 1] + 1 });
      at = haystack.indexOf(needle, end);
    }
    return false;
  });
  return found;
}

function compute(doc: ProseMirrorNode, prev: FindState, patch: Partial<FindState>): FindState {
  const next = { ...prev, ...patch };
  next.matches = findMatches(doc, next.query, next.caseSensitive, next.wholeWord);
  const keep = patch.current ?? prev.current;
  next.current = next.matches.length === 0 ? -1 : Math.min(Math.max(keep, 0), next.matches.length - 1);
  return next;
}

export const Find = Extension.create({
  name: "find",
  addProseMirrorPlugins() {
    return [
      new Plugin<FindState>({
        key: findKey,
        state: {
          init: () => EMPTY,
          apply(tr: Transaction, value: FindState, _old: EditorState, state: EditorState) {
            const meta = tr.getMeta(findKey) as Partial<FindState> | undefined;
            if (meta) {
              const queryChanged = meta.query !== undefined || meta.caseSensitive !== undefined || meta.wholeWord !== undefined;
              return compute(state.doc, value, queryChanged && meta.current === undefined ? { ...meta, current: 0 } : meta);
            }
            if (tr.docChanged && value.query && value.open) return compute(state.doc, value, {});
            return value;
          },
        },
        props: {
          decorations(state) {
            const find = findKey.getState(state);
            if (!find || !find.open || find.matches.length === 0) return null;
            return DecorationSet.create(
              state.doc,
              find.matches.map((m, i) =>
                Decoration.inline(m.from, m.to, { class: i === find.current ? "find-match find-current" : "find-match" })),
            );
          },
        },
      }),
    ];
  },
});

export function getFind(editor: Editor): FindState {
  return findKey.getState(editor.state) ?? EMPTY;
}

function send(editor: Editor, meta: Partial<FindState>, select = false) {
  const tr = editor.state.tr.setMeta(findKey, meta).setMeta("addToHistory", false);
  if (select) {
    const probe = compute(editor.state.doc, getFind(editor), meta);
    const m = probe.matches[probe.current];
    if (m) tr.setSelection(TextSelection.create(tr.doc, m.from, m.to)).scrollIntoView();
  }
  editor.view.dispatch(tr);
}

/** Changes the query or an option; the current match returns to the first one at or after the caret. */
export function setFind(editor: Editor, patch: Partial<Pick<FindState, "query" | "caseSensitive" | "wholeWord">>): void {
  const base = { ...getFind(editor), ...patch };
  const caret = editor.state.selection.from;
  const matches = findMatches(editor.state.doc, base.query, base.caseSensitive, base.wholeWord);
  const at = matches.findIndex((m) => m.from >= caret);
  send(editor, { ...patch, current: at === -1 ? 0 : at }, true);
}

function step(editor: Editor, direction: 1 | -1) {
  const find = getFind(editor);
  if (find.matches.length === 0) return;
  const next = (find.current + direction + find.matches.length) % find.matches.length;
  send(editor, { current: next }, true);
}
export const findNext = (editor: Editor): void => step(editor, 1);
export const findPrevious = (editor: Editor): void => step(editor, -1);

/** Opens the find bar, optionally with a query already in it (the Projects page calls this after opening a section). */
export function openFind(editor: Editor, query?: string, replace = false): void {
  if (query !== undefined) setFind(editor, { query });
  send(editor, { open: true, replace: replace || getFind(editor).replace, nonce: getFind(editor).nonce + 1 });
}
export function setReplacement(editor: Editor, replacement: string): void {
  send(editor, { replacement });
}
export function showReplace(editor: Editor, on: boolean): void {
  send(editor, { replace: on });
}
export function closeFind(editor: Editor): void {
  clearReplaceAllPending();
  send(editor, { open: false, replace: false });
}

function replaceRange(tr: Transaction, m: FindMatch, text: string) {
  const marks = tr.doc.nodeAt(m.from)?.marks ?? [];
  if (text === "") tr.delete(m.from, m.to);
  else tr.replaceWith(m.from, m.to, tr.doc.type.schema.text(text, marks));
}

/** Replaces the current match (keeping the marks of its first character), then moves to the next one. */
export function replaceCurrent(editor: Editor, text: string): void {
  const find = getFind(editor);
  const m = find.matches[find.current];
  if (!m) return;
  const tr = closeHistory(editor.state.tr); // never folded into typing done a moment before
  replaceRange(tr, m, text);
  tr.setMeta(findKey, { current: find.current });
  editor.view.dispatch(tr);
  const after = getFind(editor);
  const caret = m.from + text.length;
  const at = after.matches.findIndex((x) => x.from >= caret);
  if (after.matches.length) send(editor, { current: at === -1 ? 0 : at }, true);
}

// The document a Replace all produced. Cmd+Z in the find bar undoes it only while the document is
// still that one, so any later edit (or a new Replace all) ends it without extra bookkeeping. It
// belongs to the editor it was made in: another section's editor (a new one per section) never sees it.
// `at` uses the undo stack's clock (Date.now()), so a newer project change is undone first.
let replaceAllResult: { editor: Editor; doc: Editor["state"]["doc"]; at: number } | null = null;
export function replaceAllPending(editor: Editor | null | undefined): boolean {
  return !!replaceAllResult && replaceAllResult.editor === editor && editor.state.doc === replaceAllResult.doc;
}
export function replaceAllAt(): number { return replaceAllResult?.at ?? 0; }
export function clearReplaceAllPending(): void { replaceAllResult = null; }

/** Replaces every match in one transaction, so one Undo takes them all back. Returns how many. */
export function replaceAll(editor: Editor, text: string): number {
  const { matches } = getFind(editor);
  if (matches.length === 0) return 0;
  const tr = closeHistory(editor.state.tr); // never folded into typing done a moment before
  for (let i = matches.length - 1; i >= 0; i--) replaceRange(tr, matches[i], text);
  tr.setMeta(findKey, { current: 0 });
  editor.view.dispatch(tr);
  replaceAllResult = { editor, doc: editor.state.doc, at: Date.now() };
  return matches.length;
}

// A find asked for from outside a writer (the Projects page opens a section, then asks for the query).
// The writer may not be mounted yet, so the request waits a few seconds for the writer of that section.
export const OPEN_FIND_EVENT = "personal-word:open-find";
let pending: { entryId: string; query: string; at: number } | null = null;
export function requestFind(entryId: string, query: string): void {
  pending = { entryId, query, at: Date.now() };
  window.dispatchEvent(new CustomEvent(OPEN_FIND_EVENT));
}
/** Takes the waiting request when it is for this section and recent; a request for another section stays waiting. */
export function takePendingFind(entryId: string): string | null {
  const request = pending;
  if (!request || request.entryId !== entryId) return null;
  pending = null;
  return Date.now() - request.at < 5000 ? request.query : null;
}
