import { createElement, forwardRef, useRef, type InputHTMLAttributes } from "react";
import { Dropdown } from "../Dropdown";
import { HEX } from "../../looks/controls";

/** The native colour input, drawn here only so nothing else in the app has to. */
export const ColourInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, "type">>((props, ref) =>
  <input {...props} ref={ref} type="color" />);

/** Default / System / Custom choice with a swatch and the native colour panel for Custom. */
export function ColourField({ value, set, label, token, system = false }: {
  value: string; set: (value: string) => void; label: string; token: string; system?: boolean;
}) {
  const custom = HEX.test(value);
  const input = useRef<HTMLInputElement | null>(null);
  // "Custom" starts from the colour now showing, not white.
  const showing = () => {
    const now = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
    return HEX.test(now) ? now : "#000000";
  };
  const open = () => {
    const el = input.current;
    if (!el) return;
    try { if (el.showPicker) el.showPicker(); else el.click(); } catch { el.click(); }
  };
  return createElement("span", { className: "row gap-2" },
    createElement(Dropdown<string>, {
      label, value: custom ? "custom" : value,
      options: [
        { value: "default", label: "Default" },
        ...(system ? [{ value: "system", label: "System" }] : []),
        { value: "custom", label: "Custom" },
      ],
      onChange: (next) => set(next === "custom" ? (custom ? value : showing()) : next),
    }),
    custom && createElement("span", { className: "slot colour-well" },
      createElement("button", {
        type: "button", className: "context-menu-swatch slot icon-grow", "aria-label": `${label} custom colour`,
        onClick: open,
      }, createElement("span", { "aria-hidden": "true", className: "swatch-chip", style: { background: value } })),
      // The native `change` event commits. The Mac's wheel says it at every colour it passes and closes
      // when its input goes, so the input stays and takes a new value here.
      createElement("input", {
        type: "color", className: "slot", "aria-label": `${label} custom colour value`,
        tabIndex: -1, defaultValue: value,
        ref: (el: HTMLInputElement | null) => {
          input.current = el;
          if (!el) return;
          if (el.value !== value.toLowerCase()) el.value = value;
          el.onchange = () => set(el.value);
        },
      })));
}
