import { useState } from "react";
import { ContextMenu, type ContextMenuProps } from "./ContextMenu";

type Opening = Omit<ContextMenuProps, "open" | "onClose" | "onExited">;

/**
 * The one place a right-click menu is drawn. `menu` is the owner's state: a new object is a new opening,
 * `null` closes it. The last opening stays mounted while its leave runs, and each opening has its own
 * `key` (no highlight carries over, and a menu opened mid-leave replaces the leaving one: never two).
 */
export function ContextMenuSlot({ menu, onClose }: { menu: Opening | null; onClose: ContextMenuProps["onClose"] }) {
  // `n` only ever counts up: a menu opened again just after an instant close must not get the old key.
  const [last, setLast] = useState<{ props: Opening | null; n: number }>({ props: null, n: 0 });
  if (menu && menu !== last.props) setLast({ props: menu, n: last.n + 1 });
  if (!last.props) return null;
  const { x, y, label, items, target, viaKeyboard, iconColumn } = last.props;
  return (
    <ContextMenu
      key={last.n}
      {...{ x, y, label, items, target, viaKeyboard, iconColumn, onClose }}
      open={menu === last.props}
      onExited={() => setLast((now) => (now === last ? { props: null, n: now.n } : now))}
    />
  );
}
