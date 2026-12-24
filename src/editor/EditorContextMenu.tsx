// What a right press or Shift+F10 in the writing opens (K6): the menu of selected words, or else the table menu.
import { useMemo, type ReactElement, type RefObject } from "react";
import type { Editor } from "@tiptap/react";
import { Bold, ClipboardPaste, ClipboardType, Copy, Italic, Layers, MessageSquarePlus, Scissors, Strikethrough, Underline, type LucideIcon } from "lucide-react";
import type { AppContext } from "../actions/context";
import { getAction, hintFor, runAction } from "../actions/registry";
import type { ContextMenuItem } from "../components/ContextMenu";
import { ContextMenuSlot } from "../components/ContextMenuSlot";
import { lastInput } from "../inputMode";
import { runClipboard, type ClipboardAction } from "../native/clipboard";
import { wordsSelected } from "./live/selectionMenu";
import { TableContextMenu } from "./TableContextMenu";

const MARKS: [string, LucideIcon][] = [["bold", Bold], ["italic", Italic], ["underline", Underline], ["strikethrough", Strikethrough]];

function items(ctx: AppContext): ContextMenuItem[] {
  const row = (id: string, icon: LucideIcon, ruleBefore?: boolean): ContextMenuItem => {
    const { label, enabled } = getAction(id)!;
    return { label, icon, ruleBefore, hint: hintFor(id), disabled: !!enabled && !enabled(ctx), run: () => { runAction(id, ctx); } };
  };
  // Nothing is awaited before runClipboard: a browser hands over the clipboard only inside the click.
  const clipboard = (label: string, action: ClipboardAction, icon: LucideIcon, ruleBefore?: boolean): ContextMenuItem => ({
    label, icon, ruleBefore,
    run: () => { runClipboard(action, ctx.project?.id ? { projectId: ctx.project.id } : undefined).catch((error: Error) => ctx.notify(error.message)); },
  });
  return [
    {
      kind: "icons",
      label: "Format",
      options: MARKS.map(([id, icon]) => ({ id, icon, label: getAction(id)!.label, active: !!getAction(id)!.checked?.(ctx) })),
      onPick: (id) => { runAction(id, ctx); },
    },
    row("commentOnSelection", MessageSquarePlus, true),
    row("keepAsFragment", Layers),
    clipboard("Cut", "cut", Scissors, true),
    clipboard("Copy", "copy", Copy),
    clipboard("Paste", "paste", ClipboardPaste),
    row("pasteWithoutFormatting", ClipboardType),
  ];
}

export function EditorContextMenu({ editor, actionCtx, at, rootRef, onClose }: {
  editor: Editor;
  actionCtx: AppContext;
  /** Where it was asked for, from the writer's top left corner. */
  at: { x: number; y: number } | null;
  rootRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
}): ReactElement {
  // One menu per opening, read from the editor as it is then.
  const menu = useMemo(() => {
    const root = rootRef.current?.getBoundingClientRect();
    if (!at || !root || !wordsSelected(editor.state)) return null;
    return {
      x: at.x + root.left,
      y: at.y + root.top,
      label: "Selection actions",
      iconColumn: true,
      viaKeyboard: lastInput() === "key",
      items: items(actionCtx),
    };
  }, [at]);
  return (
    <>
      <ContextMenuSlot
        menu={menu}
        onClose={() => {
          onClose();
          // At once, ahead of the row's own work: a cut, a copy or a paste acts on the text that has the focus. A press
          // elsewhere gets it too, and then moves it as it would with no menu open.
          editor.view.focus();
        }}
      />
      <TableContextMenu editor={editor} at={menu ? null : at} onClose={onClose} />
    </>
  );
}
