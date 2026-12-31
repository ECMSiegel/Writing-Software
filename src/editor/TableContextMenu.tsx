import { useCallback, useRef, type ReactElement } from "react";
import type { Editor } from "@tiptap/react";
import { keepKeyFromText } from "../components/keepKeyFromText";
import { Popover, PopoverItem } from "../components/Popover";

/** Window margin the menu keeps on every side (same as ContextMenu). */
const MARGIN = 8;

type Command =
  | "addRowAfter" | "deleteRow" | "addColumnAfter" | "deleteColumn"
  | "mergeCells" | "splitCell" | "toggleHeaderRow" | "deleteTable";

/**
 * The table commands, in order, for this menu and the toolbar's Table controls panel. The menu greys a `checked` one
 * that the editor refuses now; the panel has a `menuOnly` one only where a finger points, and greys just those.
 */
export const TABLE_COMMANDS: { name: Command; label: string; checked?: true; menuOnly?: true; danger?: true }[] = [
  { name: "addRowAfter", label: "Add row below", checked: true },
  { name: "deleteRow", label: "Delete row" },
  { name: "addColumnAfter", label: "Add column after", checked: true },
  { name: "deleteColumn", label: "Delete column" },
  { name: "mergeCells", label: "Merge cells", checked: true, menuOnly: true },
  { name: "splitCell", label: "Split cell", checked: true, menuOnly: true },
  { name: "toggleHeaderRow", label: "Toggle header row" },
  { name: "deleteTable", label: "Delete table", danger: true },
];

export function TableContextMenu({
  editor,
  at,
  onClose,
}: {
  editor: Editor;
  at: { x: number; y: number } | null;
  onClose: () => void;
}): ReactElement | null {
  const anchor = useRef<HTMLSpanElement>(null);
  // Popover only measures when it is already mounted, and this menu mounts open, so it never
  // flips here. Once the menu is in the page, shift it (a CSS translate, which nothing else
  // here uses) so it opens upward / leftward when it would run past the window, and stays inside.
  const x = at?.x;
  const y = at?.y;
  const keepInWindow = useCallback(
    (menu: HTMLDivElement | null) => {
      if (!menu) return;
      menu.style.translate = "";
      const r = menu.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let left = r.left;
      let top = r.top;
      if (r.right > vw - MARGIN) left = r.left - r.width;
      if (r.bottom > vh - MARGIN) top = r.top - r.height - 2;
      left = Math.max(MARGIN, Math.min(left, vw - MARGIN - r.width));
      top = Math.max(MARGIN, Math.min(top, vh - MARGIN - r.height));
      if (left !== r.left || top !== r.top) menu.style.translate = `${left - r.left}px ${top - r.top}px`;
    },
    // A new click point is a new placement.
    [x, y],
  );
  if (!at) return null;

  const close = () => {
    onClose();
    // At once: `commands.focus()` waits a frame, and would take the focus back from a menu opened again before it.
    editor.view.focus();
  };

  const canAddRow = editor.can().addRowAfter();

  return (
    <span
      ref={anchor}
      className="table-menu-anchor"
      style={{ left: at.x, top: at.y }}
    >
      <Popover
        open
        ref={keepInWindow}
        anchor={anchor}
        morph="edge"
        highlight="follow"
        role="menu"
        label="Table actions"
        tabIndex={-1}
        className="table-context-menu menu"
        onDismiss={close}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            const items = Array.from(
              event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)'),
            );
            const at = items.indexOf(document.activeElement as HTMLElement);
            const step = event.key === "ArrowDown" ? 1 : -1;
            event.preventDefault();
            items[(at + step + items.length) % items.length]?.focus();
            return;
          }
          if (event.key !== "Escape") return keepKeyFromText(event);
          event.preventDefault();
          event.stopPropagation();
          close();
        }}
      >
        {TABLE_COMMANDS.map(({ name, label, checked, danger }, index) => (
          <PopoverItem
            key={name}
            role="menuitem"
            className={danger ? "is-danger" : undefined}
            disabled={checked && !editor.can()[name]()}
            autoFocus={index === (canAddRow ? 0 : 1) /* focus goes to the first item that is enabled */}
            onClick={() => {
              editor.chain().focus()[name]().run();
              close();
            }}
          >
            {label}
          </PopoverItem>
        ))}
      </Popover>
    </span>
  );
}
