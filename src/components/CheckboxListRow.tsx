import type { CSSProperties, HTMLAttributes, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { GripVertical } from "lucide-react";
import "./drag-reorder.css";
import "./checkbox-list-row.css";

/** What `useDragReorder().rowProps(index)` returns. */
type DragProps = {
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => void;
  style: CSSProperties | undefined;
  "data-drag-index": number;
  "data-drag-state"?: "lifted" | "shifted";
  "data-drag-edge"?: "top" | "bottom";
};

/**
 * One row of a checkbox list: dots, checkbox, name. Used by the footer items, the toolbar groups and the Prose
 * check rules, so all three line up. A press anywhere on the row except the checkbox may start a drag; a click on
 * the name toggles the checkbox.
 *
 * It is the shared tick row (`.tick-row`), in a `.stack.gap-0` list, with an optional `end` at the far edge; a list
 * in a menu adds `.tick-inset`, so its boxes start where the menu's words do. `grip` picks the first column: the
 * grip ("drag"), an invisible one that keeps its place ("hidden"), or nothing ("none").
 */
export function CheckboxListRow({
  label,
  checkboxLabel,
  checked,
  disabled,
  onChange,
  drag,
  grip,
  end,
  rowProps,
}: {
  label: string;
  checkboxLabel?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  drag?: DragProps;
  grip: "drag" | "hidden" | "none";
  end?: ReactNode;
  rowProps?: HTMLAttributes<HTMLDivElement>;
}) {
  const dragAttrs = drag
    ? {
        "data-drag-index": drag["data-drag-index"],
        "data-drag-state": drag["data-drag-state"],
        "data-drag-edge": drag["data-drag-edge"],
        style: drag.style,
        onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => {
          if ((event.target as HTMLElement).closest("input")) return;
          drag.onPointerDown(event);
        },
        onPointerMove: drag.onPointerMove,
        onPointerUp: drag.onPointerUp,
        onPointerCancel: drag.onPointerCancel,
      }
    : {};
  return (
    <div
      role="listitem"
      {...rowProps}
      {...dragAttrs}
      className={`checkbox-list-row tick-row${grip === "drag" ? " is-draggable" : ""}`}
    >
      {grip !== "none" && <GripVertical size={16} aria-hidden="true" style={grip === "hidden" ? { visibility: "hidden" } : undefined} />}
      <label className="tick-label cluster gap-2">
        <input
          type="checkbox"
          aria-label={checkboxLabel}
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.currentTarget.checked)}
        />
        {label}
      </label>
      {end ? <span className="row-trail">{end}</span> : null}
    </div>
  );
}
