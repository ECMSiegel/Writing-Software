import { useEffect, useRef, useState, type ReactNode } from "react";
import { focusByKey } from "../components/focusByKey";
import { Popover } from "../components/Popover";
import { swallowTap } from "../components/touchHold";

/** A Settings row's "Choose..." button and the list it opens (J10). Escape and a press outside shut only the list
 *  and give the button the keyboard; the press that shuts it presses nothing else. */
export function ListPopover({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const byKey = useRef(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const first = popup.current?.querySelector<HTMLInputElement>("input:not(:disabled)");
    if (byKey.current) focusByKey(first, { preventScroll: true });
    else first?.focus({ preventScroll: true });
    // Caught on the way down, wherever the keyboard stands: a press in the list can leave it on the Settings window,
    // whose own Escape would close that.
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      if (event.defaultPrevented) return; // a drag in the list took it
      event.preventDefault();
      setOpen(false);
      focusByKey(button.current);
    };
    const onPress = (event: PointerEvent) => {
      if (wrapper.current?.contains(event.target as Node)) return;
      setOpen(false);
      button.current?.focus({ preventScroll: true });
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      swallowTap(); // on an iPad the click comes later than the clean-up below
      const swallow = (click: Event) => { click.preventDefault(); click.stopPropagation(); };
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.addEventListener("pointerup", () => setTimeout(() => window.removeEventListener("click", swallow, true)), { capture: true, once: true });
    };
    document.addEventListener("keydown", onEscape, true);
    document.addEventListener("pointerdown", onPress, true);
    return () => {
      document.removeEventListener("keydown", onEscape, true);
      document.removeEventListener("pointerdown", onPress, true);
    };
  }, [open]);

  return (
    <div
      ref={wrapper}
      className="list-popover row"
      onBlur={(event) => {
        // Tab out of the list shuts it. Focus going to an ancestor is a press on a bare part of the window.
        const to = event.relatedTarget;
        if (to && !event.currentTarget.contains(to) && !to.contains(event.currentTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className="settings-text-action"
        aria-label={`Choose... ${label}`}
        aria-expanded={open}
        onClick={(event) => { byKey.current = event.detail === 0; setOpen(!open); }}
      >
        Choose...
      </button>
      <Popover ref={popup} open={open} anchor={wrapper} role="group" label={label} tabIndex={-1} className="panel">
        {children}
      </Popover>
    </div>
  );
}
