import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Check } from "lucide-react";
import { Popover } from "../../components/Popover";
import { getAction, runAction, visibleLabel } from "../../actions/registry";
import { defineToolbarGroup, type ToolbarContext } from "../core";

const ROWS = [
  { id: "format.alignLeft", icon: AlignLeft },
  { id: "format.alignCenter", icon: AlignCenter },
  { id: "format.alignRight", icon: AlignRight },
  { id: "format.alignJustify", icon: AlignJustify },
];

// One icon-only "Align" button showing the current paragraph's alignment; its menu lists the four align actions.
function AlignMenu({ t }: { t: ToolbarContext }) {
  const { ctx, ic, mp, inMore, editor } = t;
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const current = ROWS.find((r) => getAction(r.id)?.checked?.(ctx)) ?? ROWS[0];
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
  const rows = () => Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
  const openMenu = () => {
    setOpen(true);
    requestAnimationFrame(() => rows().find((r) => r.getAttribute("aria-checked") === "true")?.focus());
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const list = rows();
    const at = list.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown") list[Math.min(list.length - 1, at + 1)]?.focus();
    else if (event.key === "ArrowUp") list[Math.max(0, at - 1)]?.focus();
    else if (event.key === "Home") list[0]?.focus();
    else if (event.key === "End") list.at(-1)?.focus();
    else {
      if (event.key === "Tab") setOpen(false); // focus moves on as normal
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <span className="toolbar-anchor" data-toolbar-panel="">
      <button
        ref={button}
        type="button"
        className={ic}
        {...mp}
        aria-label="Align"
        title="Align"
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
        <current.icon size={16} aria-hidden="true" />
        <span className="toolbar-label" aria-hidden="true">
          Align
        </span>
      </button>
      <Popover
        open={open}
        anchor={button}
        onDismiss={() => setOpen(false)}
        role="menu"
        label="Align"
        tabIndex={-1}
        className={"dropdown-menu menu" + (inMore ? " toolbar-popover" : "")}
        onKeyDown={onKeyDown}
        ref={menu}
      >
        {ROWS.map((r) => {
          const label = getAction(r.id)?.label ?? r.id;
          const checked = r === current;
          return (
            <button
              key={r.id}
              type="button"
              role="menuitemradio"
              aria-checked={checked}
              data-popover-item=""
              className={"dropdown-option row gap-3" + (checked ? " is-current" : "")}
              onClick={() => {
                setOpen(false);
                runAction(r.id, ctx);
                if (inMore) t.setPanel(null);
                else editor.view.focus();
              }}
            >
              <span className="dropdown-check" aria-hidden="true">
                {checked && <Check size={16} />}
              </span>
              <r.icon size={16} aria-hidden="true" />
              <span className="row-label">{visibleLabel(label)}</span>
            </button>
          );
        })}
      </Popover>
    </span>
  );
}

defineToolbarGroup({
  id: "align",
  order: 65,
  overflowRank: 0.2,
  render: (t) => <AlignMenu t={t} />,
});
