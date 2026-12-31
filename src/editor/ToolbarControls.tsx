import { useEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { keepKeyFromText } from "../components/keepKeyFromText";
import { OverflowTip } from "../components/OverflowTip";
import { isTouch } from "../components/touchHold";
import { Popover } from "../components/Popover";
import { hintForLabel, visibleLabel } from "../actions/registry";

let touch = false;
/** For the bar: a finger or a pencil on a button leaves the keyboard, the on-screen keys and the selected words where
 *  they are, in the text. On an iPad the press would take them away before the button acts on them. */
export const keepText = {
  onPointerDown: (event: PointerEvent) => { touch = isTouch(event); },
  onMouseDown: (event: MouseEvent) => {
    if (touch && !(event.target as Element).closest("input, textarea, select, label")) event.preventDefault();
  },
};

/** The shared tip on a bar control, "Name (Key)", with the key More's row shows. In More there is none. */
export function ToolbarTip({ label, hint = hintForLabel(label), inMore, closed, children }: {
  label: string;
  hint?: string;
  inMore?: boolean;
  /** What the control opens is open. */
  closed?: boolean;
  children: ComponentProps<typeof OverflowTip>["children"];
}) {
  const name = visibleLabel(label);
  return (
    <OverflowTip label={hint ? `${name} (${hint})` : name} always={!inMore} closed={closed}>
      {children}
    </OverflowTip>
  );
}

/** Number field that lets the user type partial values without the editor overwriting them. */
export function NumberInput({
  label,
  value,
  min,
  max,
  step,
  width,
  onCommit,
  barNav,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  width?: number;
  onCommit: (n: number) => void;
  /** KB-21: on the one-stop formatting bar the box is moved past by arrow (navigation state, `readOnly`) until Enter
   * or a pointer press starts editing; Enter or Escape while editing goes back, focus kept. */
  barNav?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const pointerPress = useRef(false);
  const navState = !!barNav && !editing;
  return (
    <input
      aria-label={label}
      type="number"
      inputMode="decimal"
      min={min}
      max={max}
      step={step}
      className="toolbar-number"
      style={width !== undefined ? { width } : undefined}
      value={draft ?? String(value)}
      readOnly={navState || undefined}
      data-bar-nav={navState ? "true" : undefined}
      onChange={(event) => {
        const text = event.target.value;
        setDraft(text);
        const n = Number(text);
        if (text.trim() !== "" && n >= min && n <= max) onCommit(n);
      }}
      onBlur={() => {
        setDraft(null);
        setEditing(false);
      }}
      onPointerDown={(event) => {
        if (!barNav) return;
        if (document.activeElement !== event.currentTarget) pointerPress.current = true;
        setEditing(true);
      }}
      onFocus={() => {
        if (!barNav) return;
        // A pointer press edits at once; any other arrival (Tab, an arrow, script) starts in the navigation state.
        if (!pointerPress.current) setEditing(false);
        pointerPress.current = false;
      }}
      onKeyDown={(event) => {
        if (!barNav) {
          // In a panel the focus stays there: with it on the page, WebKit's Backspace leaves the page.
          if (event.key === "Enter") {
            const panel = event.currentTarget.closest<HTMLElement>(".popover");
            if (panel) panel.focus();
            else event.currentTarget.blur();
          }
          return;
        }
        if (!editing) {
          if (event.key !== "Enter") return;
          event.preventDefault();
          setEditing(true);
          event.currentTarget.select();
          return;
        }
        if (event.key !== "Enter" && event.key !== "Escape") return;
        // Back to moving along the bar; an applied size stays, a draft is dropped. Escape stops here, not at the bar.
        event.preventDefault();
        event.stopPropagation();
        setDraft(null);
        setEditing(false);
      }}
    />
  );
}

/** Up, Down, Home and End between More's own rows, from a row or from More's frame. A key from inside an
 * unfolded menu or panel is left to it, and the browser's own default (WebKit moves focus into the text) is stopped. */
function moveInMore(event: KeyboardEvent<HTMLDivElement>): boolean {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) || event.altKey || event.metaKey || event.ctrlKey) return false;
  const more = event.currentTarget;
  const rows = [...more.querySelectorAll<HTMLElement>("[data-popover-item]")].filter(
    (row) => row.closest(".popover") === more && row.offsetParent !== null,
  );
  const from = event.target as HTMLElement;
  if (from !== more && !rows.includes(from)) return false;
  const at = rows.indexOf(from);
  const last = rows.length - 1;
  const to =
    event.key === "Home" ? 0
    : event.key === "End" ? last
    : event.key === "ArrowDown" ? (at < 0 ? 0 : Math.min(last, at + 1))
    : at < 0 ? last : Math.max(0, at - 1);
  event.preventDefault();
  rows[to]?.focus();
  return true;
}

/** Icon button that opens a small square popover. Escape and outside pointer closes it. */
export function PanelButton({
  label,
  icon: Icon,
  open,
  onToggle,
  onEscape,
  dialogLabel,
  align = "start",
  isMore,
  inMore,
  buttonRef,
  children,
}: {
  label: string;
  icon: LucideIcon;
  open: boolean;
  onToggle: () => void;
  onEscape: () => void;
  dialogLabel: string;
  align?: "start" | "end";
  isMore?: boolean;
  /** Rendered inside the More menu: the button is a highlighted menu row. */
  inMore?: boolean;
  buttonRef?: (el: HTMLButtonElement | null) => void;
  children: ReactNode;
}) {
  const popover = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (open) popover.current?.focus();
  }, [open]);
  return (
    <span className="toolbar-anchor" data-toolbar-panel="">
      <ToolbarTip label={label} inMore={inMore} closed={open}>
        <button
          ref={(el) => {
            anchor.current = el;
            buttonRef?.(el);
          }}
          type="button"
          className={inMore ? "toolbar-icon" : "toolbar-icon slot-toolbar"}
          aria-label={label}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={onToggle}
          {...(inMore ? { "data-popover-item": "" } : {})}
        >
          <Icon size={16} aria-hidden="true" />
          <span className="toolbar-label" aria-hidden="true">
            {visibleLabel(label)}
          </span>
        </button>
      </ToolbarTip>
      <Popover
        open={open}
        anchor={anchor}
        role="dialog"
        label={dialogLabel}
        tabIndex={-1}
        align={align}
        className={"toolbar-popover" + (isMore ? " is-more" : "")}
        highlight={isMore ? "follow" : null}
        ref={popover}
        onKeyDown={(event) => {
          if (isMore && moveInMore(event)) return;
          if (event.key !== "Escape") return keepKeyFromText(event);
          event.preventDefault();
          event.stopPropagation();
          onEscape();
        }}
      >
        {children}
      </Popover>
    </span>
  );
}
