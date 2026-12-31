import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type HTMLAttributes, type KeyboardEvent } from "react";
import { Check, type LucideIcon } from "lucide-react";
import { animatesNow, lastInput } from "../inputMode";
import { spacePx, usePresence } from "../motion";
import { actionsFor, runAction, type ActionTarget } from "../actions/registry";
import { useOptionalAppContext } from "../actions/context";
import { focusByKey } from "./focusByKey";
import { keepKeyFromText } from "./keepKeyFromText";
import { onPressOutside } from "./pressOutside";
import { OverflowTip } from "./OverflowTip";
import { stripMove } from "./stripMove";
import { byTouch, HOLD_DRAG_EVENT, swallowTap } from "./touchHold";
import "./popover.css";
import "./dropdown.css";
import "./context-menu.css";

export type ContextMenuItem =
  | {
      kind?: undefined;
      label: string;
      run: () => void;
      disabled?: boolean;
      /** Destructive: drawn in --danger. */
      danger?: boolean;
      /** Ticked or not. When any item of a menu sets it, every row reserves the check column and
       *  rows that set it are menuitemcheckbox rows (the sort menu's check). */
      checked?: boolean;
      /** Draw a rule above this row (the first row of the list's own actions). */
      ruleBefore?: boolean;
      icon?: LucideIcon;
      /** The row's key or a short note, at its end. */
      hint?: string;
    }
  | ContextMenuSwatches
  | ContextMenuIconRow;

/**
 * A row of icon buttons (bold, italic and the like). One stop in the Up/Down order, with the same
 * Left/Right, Home/End and Enter/Space as the swatches row; picking closes the menu.
 */
export type ContextMenuIconRow = {
  kind: "icons";
  label: string;
  /** `active`: the button is a toggle and this is its state. */
  options: { id: string; label: string; icon: LucideIcon; active?: boolean }[];
  onPick: (id: string) => void;
  disabled?: undefined;
};

/**
 * A custom row (T12): a rule, then one row of square colour swatches. The row is one stop in the
 * Up/Down order; Left/Right move among the swatches (roving tabindex, wraps), Home/End go to the
 * first/last, Enter/Space pick. Picking closes the menu and returns focus like any item.
 */
export type ContextMenuSwatches = {
  kind: "swatches";
  label: string;
  /** The id of the marked (current) option. */
  value: string;
  /** `colour` is any CSS colour, e.g. `var(--swatch-purple)`. */
  options: { id: string; label: string; colour: string }[];
  onPick: (id: string) => void;
  /** Adds a ninth "Custom colour" slot; the owner of the menu opens its own colour input over that slot. */
  onCustom?: (slot: DOMRect) => void;
  disabled?: undefined;
};

/** One plain row. With `iconColumn` the places are icon, label, key or hint, tick, and the icon box and
 *  the tick are kept empty when unused (K16.16); without it the tick comes first and only a row with an
 *  icon draws one. */
export function ContextMenuRow({
  item,
  checkColumn,
  iconColumn,
  highlighted,
  ...rest
}: HTMLAttributes<HTMLDivElement> & {
  item: Extract<ContextMenuItem, { kind?: undefined }>;
  checkColumn?: boolean;
  iconColumn?: boolean;
  highlighted?: boolean;
}) {
  const tick = checkColumn && (
    <span className="dropdown-check" aria-hidden="true">
      {item.checked && <Check size={16} />}
    </span>
  );
  const label = <span className="row-label">{item.label}</span>;
  const hint = item.hint && (
    <span className="popover-shortcut row-trail" aria-hidden="true">
      {item.hint}
    </span>
  );
  return (
    <div
      {...rest}
      role={item.checked === undefined ? "menuitem" : "menuitemcheckbox"}
      aria-checked={item.checked}
      aria-disabled={item.disabled || undefined}
      data-highlighted={highlighted ? "" : undefined}
      data-danger={item.danger ? "" : undefined}
      className="dropdown-option context-menu-item row"
    >
      {iconColumn ? (
        <>
          <span className="context-menu-icon" aria-hidden="true">
            {item.icon && <item.icon size={16} />}
          </span>
          {label}
          {hint}
          {tick}
        </>
      ) : (
        <>
          {tick}
          {item.icon && <item.icon size={16} aria-hidden="true" />}
          {label}
          {hint}
        </>
      )}
    </div>
  );
}

/** The icons row. `at` is the one button in the Tab order. */
export function ContextMenuIcons({
  item,
  at = 0,
  buttonRef,
  onChoose,
}: {
  item: ContextMenuIconRow;
  at?: number;
  buttonRef?: (n: number, el: HTMLButtonElement | null) => void;
  onChoose?: (n: number) => void;
}) {
  return (
    <div role="group" aria-label={item.label} className="row" onPointerDown={(e) => e.preventDefault()}>
      <div className="cluster gap-1 flush-start">
        {item.options.map((o, n) => (
          <OverflowTip key={o.id} label={o.label} always>
            <button
              ref={(el) => buttonRef?.(n, el)}
              type="button"
              aria-label={o.label}
              aria-pressed={o.active}
              tabIndex={n === at ? 0 : -1}
              className="icon-button slot icon-grow"
              onClick={() => onChoose?.(n)}
            >
              <o.icon size={16} aria-hidden="true" />
            </button>
          </OverflowTip>
        ))}
      </div>
    </div>
  );
}

/** Window margin the menu keeps on every side. */
const MARGIN = 8;

/**
 * The app's right-click / Shift+F10 menu. Rendered in
 * place (no portal) as an absolutely positioned child of whatever draws it; `x`/`y`
 * are viewport pixels and the menu converts them to that containing box. Rows reuse
 * dropdown.css; hover and the keyboard highlight come from the one shared
 * emphasis rule in styles.css ([role="menuitem"], [data-highlighted]).
 * A pointer open fades in and a pointer close fades out (usePresence); a menu opened by a key, an
 * Escape or Tab close and Reduce Motion are instant. ContextMenuSlot keeps it mounted while it leaves.
 */
export function ContextMenu({
  x,
  y,
  label,
  items: given,
  target,
  viaKeyboard,
  iconColumn,
  open,
  onClose,
  onExited,
}: {
  x: number;
  y: number;
  label: string;
  items: ContextMenuItem[];
  /** The row this menu is for: the actions list adds its own entries for this kind after `items`. */
  target?: { kind: ActionTarget; id: string };
  viaKeyboard: boolean;
  /** Every plain row keeps a 16 px icon column, and ticks move to the end (K16.16). */
  iconColumn?: boolean;
  /** False once the menu is closing: it stays drawn, inert, until `onExited`. */
  open: boolean;
  /** `restore`: focus goes back to the row (Escape, or an item ran). */
  onClose: (restore: boolean) => void;
  /** The menu is gone from the page (its leave ended, or it left at once). */
  onExited: () => void;
}) {
  const id = useId();
  const appContext = useOptionalAppContext();
  const fromActions: ContextMenuItem[] =
    target && appContext
      ? actionsFor(target.kind)
          .filter((a) => !a.enabled || a.enabled(appContext, { id: target.id }))
          .map((a, i): ContextMenuItem => ({
            label: a.menuLabel ?? a.label,
            ruleBefore: i === 0,
            checked: a.checked ? a.checked(appContext) : undefined,
            run: () => { runAction(a.id, appContext, { id: target.id }); },
          }))
      : [];
  // MN-14: in a row's menu (one with a target and action rows) Delete is last, after those action rows.
  const isDanger = (it: ContextMenuItem) => it.kind === undefined && !!it.danger;
  const items: ContextMenuItem[] = fromActions.length
    ? [...given.filter((it) => !isDanger(it)), ...fromActions, ...given.filter(isDanger)]
    : given;
  const menu = useRef<HTMLDivElement>(null);
  const checkColumn = items.some((it) => it.kind === undefined && it.checked !== undefined);
  const enabled = items.map((it, i) => (it.disabled ? -1 : i)).filter((i) => i >= 0);
  const [highlight, setHighlight] = useState(viaKeyboard ? (enabled[0] ?? -1) : -1);
  // The active swatch of each swatch row (roving tabindex), starting on its current value. An icons
  // row uses the same place and buttons below, starting on its first.
  const [swatchAt, setSwatchAt] = useState<Record<number, number>>(() =>
    Object.fromEntries(
      items.flatMap((it, i) =>
        it.kind === "swatches" ? [[i, it.onCustom && it.value.startsWith("#") ? it.options.length : Math.max(0, it.options.findIndex((o) => o.id === it.value))]] : [],
      ),
    ),
  );
  const swatchButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  const customColourButtons = useRef<Record<number, HTMLButtonElement | null>>({});
  /** Moves the highlight; DOM focus follows into a swatch row and back to the menu. */
  const highlightAt = (index: number) => {
    setHighlight(index);
    if (items[index]?.kind === "swatches" && swatchAt[index] === items[index].options.length) focusByKey(customColourButtons.current[index], { preventScroll: true });
    else if (items[index]?.kind) focusByKey(swatchButtons.current[`${index}:${swatchAt[index] ?? 0}`], { preventScroll: true });
    else if (menu.current && menu.current !== document.activeElement) menu.current.focus({ preventScroll: true });
    reveal(index);
  };
  /** Keeps row `index` fully inside a long menu by moving only the menu's own scroll: a scroll of
   *  the sidebar or page behind it would close the menu. */
  const reveal = (index: number) => {
    const el = menu.current;
    const row =
      items[index]?.kind
        ? swatchButtons.current[`${index}:0`]?.closest<HTMLElement>('[role="group"]')
        : document.getElementById(`${id}-${index}`);
    if (!el || !row) return;
    const top = el.getBoundingClientRect().top + el.clientTop;
    const r = row.getBoundingClientRect();
    // Rounded up: WebKit drops the fraction of a scroll position, which left the row a pixel outside.
    if (r.top < top) el.scrollTop -= Math.ceil(top - r.top);
    else if (r.bottom > top + el.clientHeight) el.scrollTop += Math.ceil(r.bottom - (top + el.clientHeight));
  };
  const moveSwatch = (index: number, to: number) => {
    setSwatchAt((s) => ({ ...s, [index]: to }));
    if (items[index]?.kind === "swatches" && to === items[index].options.length) focusByKey(customColourButtons.current[index]);
    else focusByKey(swatchButtons.current[`${index}:${to}`]);
  };

  // Place at (x, y), flipped up/left and clamped inside the window, then
  // converted from viewport to containing-block coordinates.
  useLayoutEffect(() => {
    const el = menu.current;
    if (!el) return;
    // Untransformed size and the containing block's padding-box origin, so the
    // fade's starting transform cannot skew the measurement.
    el.style.maxHeight = "";
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const parent = el.offsetParent;
    const box = parent?.getBoundingClientRect();
    const origin = {
      left: (box?.left ?? 0) + (parent?.clientLeft ?? 0),
      top: (box?.top ?? 0) + (parent?.clientTop ?? 0),
    };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = x + w > vw - MARGIN ? x - w : x;
    let top = y + h > vh - MARGIN ? y - h : y;
    left = Math.max(MARGIN, Math.min(left, vw - MARGIN - w));
    // Stay MARGIN below the top of the nearest box that clips the menu (the sidebar's box under the
    // tab strip; main.library on the Projects page) and of the window.
    let clip: Element | null = parent;
    while (clip) {
      const s = getComputedStyle(clip);
      if (s.overflowX !== "visible" || s.overflowY !== "visible") break;
      clip = clip.parentElement;
    }
    const clipTop = clip ? clip.getBoundingClientRect().top + clip.clientTop : 0;
    top = Math.max(MARGIN, clipTop + MARGIN, Math.min(top, vh - MARGIN - h));
    // A menu taller than what is left below that top scrolls instead of running off the window.
    if (top + h > vh - MARGIN) el.style.maxHeight = vh - MARGIN - top + "px";
    el.style.left = left - origin.left + "px";
    el.style.top = top - origin.top + "px";
    // A keyboard open whose first row is the icons row starts on its button: the menu itself would
    // show no highlight there, and Enter would press a button nobody can see is chosen.
    const first = items[highlight]?.kind === "icons" ? swatchButtons.current[`${highlight}:${swatchAt[highlight] ?? 0}`] : null;
    if (first) focusByKey(first, { preventScroll: true });
    else el.focus({ preventScroll: true });
  }, [x, y]);

  const { mounted, closing } = usePresence(
    open,
    menu,
    () => ({ opacity: 0, transform: `translateY(${-spacePx(1)}px)` }),
    { showSpeed: "fast", hideSpeed: "fast", showEasing: "out", hideEasing: "in", animate: () => !viaKeyboard && animatesNow() },
  );
  useEffect(() => {
    if (!mounted) onExited();
  }, [mounted]);

  // Dismiss on a press outside, a window resize or any scroll (not while it is leaving).
  useEffect(() => {
    if (!open) return;
    const unpress = onPressOutside((target) => !menu.current?.contains(target), () => {
      swallowTap(); // a finger's tap outside only closes the menu
      onClose(false);
    }, true);
    const away = () => onClose(false);
    // Only a scroll that moves the rows (the sidebar's list, or the page) closes
    // it; the editor scrolling its caret into view does not.
    const scrolled = (e: Event) => {
      const host = menu.current?.parentElement;
      const t = e.target;
      // A long menu scrolls its own rows; that never closes it.
      if (t instanceof Node && menu.current?.contains(t)) return;
      // An iPad moves the whole page back when its keyboard goes, which the menu's own focus makes it do.
      if (t === document && byTouch()) return;
      if (!(t instanceof Node) || !host || t.contains(host) || host.contains(t)) away();
    };
    window.addEventListener("resize", away);
    window.addEventListener(HOLD_DRAG_EVENT, away);
    window.addEventListener("scroll", scrolled, true);
    return () => {
      unpress();
      window.removeEventListener("resize", away);
      window.removeEventListener(HOLD_DRAG_EVENT, away);
      window.removeEventListener("scroll", scrolled, true);
    };
  }, [open, onClose]);

  const choose = (index: number, swatch = swatchAt[index]) => {
    const it = items[index];
    if (!it || it.disabled) return;
    if (it.kind === "swatches" && it.onCustom && swatch >= it.options.length) {
      it.onCustom(customColourButtons.current[index]!.getBoundingClientRect());
      onClose(true);
    } else if (it.kind) {
      const option = it.options[swatch ?? 0];
      if (option) { onClose(true); it.onPick(option.id); }
    } else { onClose(true); it.run(); }
  };
  const step = (delta: 1 | -1) => {
    if (!enabled.length) return;
    const at = enabled.indexOf(highlight);
    const next =
      at < 0
        ? delta > 0
          ? enabled[0]
          : enabled[enabled.length - 1]
        : enabled[Math.max(0, Math.min(enabled.length - 1, at + delta))];
    highlightAt(next);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const row = items[highlight];
    const count = row?.kind ? row.options.length + (row.kind === "swatches" && row.onCustom ? 1 : 0) : 0;
    const to = stripMove(e.key, swatchAt[highlight] ?? 0, count);
    if (to !== null) moveSwatch(highlight, to);
    else if (e.key === "ArrowDown") step(1);
    else if (e.key === "ArrowUp") step(-1);
    else if (e.key === "Home") highlightAt(enabled[0] ?? -1);
    else if (e.key === "End") highlightAt(enabled.at(-1) ?? -1);
    else if (e.key === "Enter" || e.key === " ") choose(highlight);
    else if (e.key === "Escape") onClose(true);
    else if (e.key === "Tab") {
      onClose(false);
      return;
    } else {
      keepKeyFromText(e);
      return;
    }
    // Handled here: the sidebar's own Escape (hide an unpinned sidebar) and
    // the row's chord handler must not see it.
    e.preventDefault();
    e.stopPropagation();
  };

  if (!mounted) return null;
  return (
    <div
      ref={menu}
      className="popover dropdown-menu context-menu menu"
      role="menu"
      aria-label={label}
      tabIndex={-1}
      aria-activedescendant={highlight >= 0 && !items[highlight]?.kind ? `${id}-${highlight}` : undefined}
      data-state={closing ? "closing" : undefined}
      inert={closing}
      aria-hidden={closing || undefined}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((it, index) =>
        it.kind === "swatches" ? (
          <Fragment key={it.label}>
            <div className="menu-rule" role="separator" />
            <div
              role="group"
              aria-label={it.label}
              className="context-menu-swatches row"
              onPointerDown={(e) => e.preventDefault()}
            >
              <div className="cluster gap-0 flush-start">
                {it.options.map((o, n) => (
                  <button
                    key={o.id}
                    ref={(el) => {
                      swatchButtons.current[`${index}:${n}`] = el;
                    }}
                    type="button"
                    role="menuitemradio"
                    aria-checked={o.id === it.value}
                    aria-label={o.label}
                    tabIndex={n === (swatchAt[index] ?? 0) ? 0 : -1}
                    className="context-menu-swatch slot icon-grow"
                    onClick={() => choose(index, n)}
                  >
                    <span aria-hidden="true" className="swatch-chip" style={{ background: o.colour }} />
                  </button>
                ))}
                {it.onCustom && (
                  // MN-22: the empty ninth slot says what it is, on pointer rest and on keyboard focus.
                  <OverflowTip label="Custom colour" always>
                    <button
                      ref={(el) => { customColourButtons.current[index] = el; }}
                      type="button"
                      role="menuitemradio"
                      aria-checked={it.value.startsWith("#")}
                      aria-label="Custom colour"
                      tabIndex={(swatchAt[index] ?? 0) === it.options.length ? 0 : -1}
                      className="context-menu-swatch slot icon-grow"
                      // The keys pick where the focus is, however it got here. A click says which square it was.
                      onFocus={() => {
                        setHighlight(index);
                        setSwatchAt((s) => ({ ...s, [index]: it.options.length }));
                      }}
                      onClick={() => choose(index, it.options.length)}
                    >
                      <span
                        aria-hidden="true"
                        className="swatch-chip"
                        style={it.value.startsWith("#") ? { background: it.value } : { outline: "1px solid var(--muted)", outlineOffset: "-1px" }}
                      />
                    </button>
                  </OverflowTip>
                )}
              </div>
            </div>
          </Fragment>
        ) : it.kind === "icons" ? (
          <ContextMenuIcons
            key={it.label}
            item={it}
            at={swatchAt[index]}
            buttonRef={(n, el) => {
              swatchButtons.current[`${index}:${n}`] = el;
            }}
            onChoose={(n) => choose(index, n)}
          />
        ) : (
        <Fragment key={it.label}>
        {it.ruleBefore && <div className="menu-rule" role="separator" />}
        <ContextMenuRow
          item={it}
          checkColumn={checkColumn}
          iconColumn={iconColumn}
          highlighted={index === highlight}
          id={`${id}-${index}`}
          // Only a pointer that moves: one that rests where a menu opens by key would choose the row under it.
          onPointerMove={() => !it.disabled && lastInput() === "pointer" && setHighlight(index)}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => choose(index)}
        />
        </Fragment>
        ),
      )}
    </div>
  );
}

export type ContextMenuProps = Parameters<typeof ContextMenu>[0];
