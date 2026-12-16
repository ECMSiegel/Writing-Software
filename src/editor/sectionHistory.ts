import type { Editor, JSONContent } from "@tiptap/core";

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
    return editor;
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

export function createSectionHistoryKeeper(): SectionHistoryKeeper {
  return new SectionHistoryKeeper();
}
