import type { Editor, JSONContent } from "@tiptap/core";
import type { Project } from "../model";
import { setOnScreen } from "../undo/editorMarks";
import { heldRepair } from "./mountRepair";

/** Identifies a parked section editor instance across a remount. */
export type SectionKey = {
  projectId: string;
  entryId: string;
  epoch: number | string;
};

type ParkedEntry = {
  key: SectionKey;
  editor: Editor;
};

function keyString(key: SectionKey): string {
  return `${key.projectId}:${key.entryId}:${key.epoch}`;
}
const sectionOf = (key: SectionKey) => `${key.projectId}:${key.entryId}`;

/** Whether the editor's document is `content` (parsed in its own schema); false when it does not parse. */
export function showsContent(editor: Editor, content: JSONContent): boolean {
  try {
    return editor.state.doc.eq(editor.state.schema.nodeFromJSON(content));
  } catch {
    return false;
  }
}

/**
 * SC-9: one pane's way to its keeper, for the section bodies in the mode (`ScrollProps.history`). Bound to the open
 * project and the epoch the pane was drawn under. `resume` checks the kept editor out (exclusive) when its document is
 * the saved `content`; `lend` records a new editor as the section's; `park` hands the editor back when its body leaves
 * and parks it only when the keeper's checks pass (see `handBack`), else destroys it once. True when parked.
 */
export type SectionHistoryPort = {
  resume(entryId: string, content: JSONContent): Editor | null;
  lend(entryId: string, editor: Editor): void;
  park(entryId: string, editor: Editor): boolean;
};

const destroyedEditors = new WeakSet<Editor>();

function destroyOnce(editor: Editor): void {
  if (destroyedEditors.has(editor)) return;
  destroyedEditors.add(editor);
  editor.destroy();
}

/**
 * Retains unmounted Tiptap Editor instances (and their ProseMirror history) across
 * section remounts, keyed by `projectId:entryId:epoch` with exclusive checkout.
 */
export class SectionHistoryKeeper {
  private readonly parked = new Map<string, ParkedEntry>();
  /** SC-9: the editor each section has out (resumed or lent), and the epoch it went out under. */
  private readonly out = new Map<string, { editor: Editor; epoch: number | string }>();
  /** SC-9: sections whose editor is out while a change made outside it changed or removed the section. */
  private readonly changedOutside = new Set<string>();
  private disposed = false;

  /**
   * `liveEpoch`: the editors' live epoch (App's); an editor out under another epoch is never parked. `saved`: the
   * section's content in the open project as it is now (null when the open project has no such section); an editor is
   * parked only when its document is that content. Without it nothing is parked.
   */
  constructor(
    private readonly liveEpoch?: () => number | string,
    private readonly saved?: (key: SectionKey) => JSONContent | null,
  ) {}

  get size(): number {
    return this.parked.size;
  }

  park(key: SectionKey, editor: Editor): void {
    const k = keyString(key);
    const existing = this.parked.get(k);
    if (existing && existing.editor !== editor) {
      destroyOnce(existing.editor);
    }
    this.parked.set(k, { key: { ...key }, editor });
    setOnScreen(editor, false);
  }

  resume(key: SectionKey, content: JSONContent): Editor | null {
    const k = keyString(key);
    const entry = this.parked.get(k);
    if (!entry) return null;
    this.parked.delete(k);

    const { editor } = entry;
    let parsed;
    try {
      parsed = editor.state.schema.nodeFromJSON(content);
    } catch {
      destroyOnce(editor);
      return null;
    }
    if (!editor.state.doc.eq(parsed)) {
      destroyOnce(editor);
      return null;
    }
    this.lend(key, editor);
    return editor;
  }

  /** SC-9: records a new editor as the one this section has out (resumed editors are recorded by `resume`). */
  lend(key: SectionKey, editor: Editor): void {
    this.out.set(sectionOf(key), { editor, epoch: key.epoch });
    this.changedOutside.delete(sectionOf(key));
    setOnScreen(editor, true);
  }

  /**
   * SC-9: a change made outside the section's editors changed or removed it (App's `mutate` without an edit): its
   * parked editor is forgotten (unless the step ran in it too, and it shows the new words already), and an editor it
   * has out is known to differ from the saved content for that reason.
   */
  outsideChange(projectId: string, entryId: string): void {
    for (const { key, editor } of [...this.parked.values()]) {
      if (key.projectId !== projectId || key.entryId !== entryId) continue;
      const saved = this.saved?.(key);
      if (!saved || !showsContent(editor, saved)) this.forget(key);
    }
    const section = `${projectId}:${entryId}`;
    if (this.out.has(section)) this.changedOutside.add(section);
  }

  /**
   * SC-9: an editor whose body leaves. Parked under `key` only when it is the editor this section has out, under the
   * key's epoch, which is still the live one; it holds no repair made on load that no edit has written yet (SC-22);
   * the open project still has the section and its saved content is the editor's document (read now, after the
   * body has handed on its last input: every write reaches the open project in the same call); and the keeper is
   * open. Otherwise it is destroyed once. Returns why it was not parked, or null when parked.
   */
  handBack(key: SectionKey, editor: Editor): string | null {
    const section = sectionOf(key);
    const out = this.out.get(section);
    const changedOutside = out?.editor === editor && this.changedOutside.delete(section);
    if (out?.editor === editor) this.out.delete(section);
    const saved = this.saved?.(key) ?? null;
    const why = this.disposed ? "closed"
      : out?.editor !== editor ? "not this section's editor"
      : out.epoch !== key.epoch || (this.liveEpoch !== undefined && this.liveEpoch() !== key.epoch) ? "old epoch"
      : heldRepair(editor) ? "held repair"
      : saved === null ? "removed"
      : showsContent(editor, saved) ? null
      : changedOutside ? "changed outside"
      : "unreported change";
    // A document the open project does not have, with no outside change to explain it: a change its editor never
    // wrote (or a write that was dropped). The one drop that may lose words: never silent (owner, 2026-12-16).
    if (why === "unreported change") console.warn("Section history dropped: a change its editor never reported", { entryId: key.entryId });
    if (why) destroyOnce(editor);
    else this.park(key, editor);
    return why;
  }

  /**
   * SC-9, after every editor of `projectId` is remounted under `epoch`: each editor parked under an older epoch moves
   * to `epoch` when `unchanged(entryId, editor)` says its document is still the saved one, else it is destroyed once.
   */
  rekey(projectId: string, epoch: number | string, unchanged: (entryId: string, editor: Editor) => boolean): void {
    for (const [k, entry] of [...this.parked]) {
      if (entry.key.projectId !== projectId || entry.key.epoch === epoch) continue;
      this.parked.delete(k);
      if (unchanged(entry.key.entryId, entry.editor)) this.park({ ...entry.key, epoch }, entry.editor);
      else destroyOnce(entry.editor);
    }
  }

  /** SC-9: the project is closed, switched or wholly restored: every parked editor is destroyed and nothing parks again. */
  dispose(): void {
    this.disposed = true;
    this.out.clear();
    this.changedOutside.clear();
    this.forgetAll();
  }

  forget(filter: Partial<SectionKey>): void {
    for (const [k, entry] of this.parked) {
      if (filter.projectId !== undefined && entry.key.projectId !== filter.projectId) continue;
      if (filter.entryId !== undefined && entry.key.entryId !== filter.entryId) continue;
      if (filter.epoch !== undefined && entry.key.epoch !== filter.epoch) continue;
      this.parked.delete(k);
      destroyOnce(entry.editor);
    }
  }

  forgetAll(): void {
    for (const entry of this.parked.values()) {
      destroyOnce(entry.editor);
    }
    this.parked.clear();
  }
}

export function createSectionHistoryKeeper(
  liveEpoch?: () => number | string,
  saved?: (key: SectionKey) => JSONContent | null,
): SectionHistoryKeeper {
  return new SectionHistoryKeeper(liveEpoch, saved);
}

/** Equal as saved JSON: arrays by index, objects by their keys, a key holding `undefined` counted as absent. */
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const other = b as unknown[];
    return a.length === other.length && a.every((item, i) => sameJson(item, other[i]));
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) if (!sameJson(left[key], right[key])) return false;
  return true;
}

/**
 * SC-9: the ids of `before`'s entries whose content `after` changed or that `after` removed, in
 * `before`'s order. Only `content` is compared (not `contentRevision`, which an undo restore leaves
 * older, nor the title, text or any other field); an unchanged entry is never listed.
 */
export function evictionsFor(before: Project, after: Project): string[] {
  const next = new Map(after.entries.map((entry) => [entry.id, entry]));
  return before.entries
    .filter((entry) => {
      const now = next.get(entry.id);
      return !now || !sameJson(entry.content, now.content);
    })
    .map((entry) => entry.id);
}
