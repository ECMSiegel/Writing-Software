import type { Editor } from "@tiptap/core";

/** An extension's own keyboard shortcuts, run directly: no view is mounted in a unit test (no DOM). */
export function shortcutsOf(editor: Editor, name: string, standIn: unknown = editor) {
  const ext = editor.extensionManager.extensions.find((item) => item.name === name)!;
  return (ext.config.addKeyboardShortcuts as any).call({ name: ext.name, options: ext.options, storage: ext.storage, editor: standIn });
}
