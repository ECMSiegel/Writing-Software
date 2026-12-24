import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Check, type LucideIcon } from "lucide-react";
import { keepKeyFromText } from "../components/keepKeyFromText";
import { OverflowTip } from "../components/OverflowTip";
import { Popover } from "../components/Popover";
import type { ToolbarContext, ToolbarMenuRow } from "./core";

/** The rows of a toolbar menu. Once any row is a choice, every row is a radio item and keeps the tick column.
 *  `iconColumn`: every row keeps a 16 px icon box and the tick moves to the end (K16.16). */
export function ToolbarMenuRows({
  rows,
  iconColumn,
  onRun,
}: {
  rows: ToolbarMenuRow[];
  iconColumn?: boolean;
  onRun?: (row: ToolbarMenuRow) => void;
}) {
  const choice = rows.some((row) => row.checked !== undefined);
  return rows.map((row) => {
    const tick = choice && (
      <span className="dropdown-check" aria-hidden="true">
        {row.checked && <Check size={16} />}
      </span>
    );
    const label = <span className="row-label">{row.label}</span>;
    return (
      <button
        key={row.id}
        type="button"
        role={choice ? "menuitemradio" : "menuitem"}
        aria-checked={choice ? !!row.checked : undefined}
        aria-label={row.ariaLabel}
        aria-disabled={row.disabled || undefined}
        data-popover-item=""
        className={"dropdown-option row gap-3" + (row.checked ? " is-current" : "")}
        onClick={() => {
          if (!row.disabled) onRun?.(row);
        }}
      >
        {iconColumn ? (
          <>
            <span className="context-menu-icon" aria-hidden="true">
              {row.icon && <row.icon size={16} />}
            </span>
            {label}
            {tick}
          </>
        ) : (
          <>
            {tick}
            {row.icon && <row.icon size={16} aria-hidden="true" />}
            {label}
          </>
        )}
      </button>
    );
  });
}

/** An icon-only toolbar button (no caret) that opens a menu of rows. */
export function ToolbarMenu({
  t,
  label,
  icon: Icon,
  role,
  rows,
  iconColumn,
}: {
  t: ToolbarContext;
  label: string;
  icon: LucideIcon;
  role: "menu";
  rows: ToolbarMenuRow[];
  iconColumn?: boolean;
}) {
  const { ic, mp, inMore, editor } = t;
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  // Escape closes the menu even before focus has moved into it.
  useEffect(() => {
    if (!open) return;
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
    };
    document.addEventListener("keydown", onEscape, true);
    return () => document.removeEventListener("keydown", onEscape, true);
  }, [open]);
  /** The rows the keys can stop on: a disabled row is passed over, as in the right-click menu. */
  const stops = () =>
    Array.from(menu.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"])') ?? []);
  const openMenu = () => {
    setOpen(true);
    requestAnimationFrame(() => {
      const list = stops();
      (list.find((r) => r.getAttribute("aria-checked") === "true") ?? list[0])?.focus();
    });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const list = stops();
    const at = list.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown") list[Math.min(list.length - 1, at + 1)]?.focus();
    else if (event.key === "ArrowUp") list[Math.max(0, at - 1)]?.focus();
    else if (event.key === "Home") list[0]?.focus();
    else if (event.key === "End") list.at(-1)?.focus();
    else {
      if (event.key === "Tab") setOpen(false); // focus moves on as normal
      else keepKeyFromText(event);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <span className="toolbar-anchor" data-toolbar-panel="">
      <OverflowTip label={label} always={!inMore} closed={open}>
        <button
          ref={button}
          type="button"
          className={ic}
          {...mp}
          aria-label={label}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => (open ? setOpen(false) : openMenu())}
          onKeyDown={(event) => {
            // On the bar only: inside More the arrows move between More rows.
            if (inMore || open || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
            event.preventDefault();
            openMenu();
          }}
        >
          <Icon size={16} aria-hidden="true" />
          <span className="toolbar-label" aria-hidden="true">
            {label}
          </span>
        </button>
      </OverflowTip>
      <Popover
        open={open}
        anchor={button}
        onDismiss={() => setOpen(false)}
        role={role}
        label={label}
        tabIndex={-1}
        className={"dropdown-menu menu" + (iconColumn ? " stack gap-0" : "") + (inMore ? " toolbar-popover" : "")}
        onKeyDown={onKeyDown}
        ref={menu}
      >
        <ToolbarMenuRows
          rows={rows}
          iconColumn={iconColumn}
          onRun={(row) => {
            setOpen(false);
            row.run();
            if (inMore) t.setPanel(null);
            else editor.view.focus();
          }}
        />
      </Popover>
    </span>
  );
}
