import { createElement, useRef } from "react";
import { Dropdown } from "../../components/Dropdown";
import { applyAppearanceControls, repaintCustomTints, type AppearanceControls } from "../../looks/controls";
import { applyLook, resolveLook } from "../../looks/looks";
import { lookId } from "./look";
import { defineSetting, onSettingsChange, readSetting } from "../store";

const HEX = /^#[0-9a-f]{6}$/i;
const colour = (raw: unknown): string | undefined =>
  raw === "default" || (typeof raw === "string" && HEX.test(raw)) ? raw as string : undefined;
const accentValue = (raw: unknown): string | undefined =>
  raw === "default" || raw === "system" || (typeof raw === "string" && HEX.test(raw)) ? raw as string : undefined;

function ColourControl({ value, set, label, token, system = false }: {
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
    custom && createElement("span", { className: "row" },
      createElement("button", {
        type: "button", className: "context-menu-swatch slot icon-grow", "aria-label": `${label} custom colour`,
        onClick: open,
      }, createElement("span", { "aria-hidden": "true", className: "swatch-chip", style: { background: value } })),
      // Only the native `change` event commits; dragging in the panel fires `input` many times.
      createElement("input", {
        key: value, type: "color", className: "visually-hidden", "aria-label": `${label} custom colour value`,
        tabIndex: -1, defaultValue: value,
        ref: (el: HTMLInputElement | null) => {
          input.current = el;
          if (el) el.onchange = () => set(el.value);
        },
      })));
}

export const accent = defineSetting<string>({
  id: "accent", reach: "app", default: "default", parse: accentValue,
  label: "Accent colour", tab: "appearance", group: "Personal colours", order: 20,
  keywords: ["accent", "colour", "color", "system"],
  control: { kind: "custom", render: ({ value, set }) => createElement(ColourControl, {
    value: String(value), set: (v) => set(v), label: "Accent colour", token: "--accent-plain", system: true,
  }) },
});

export const pageColour = defineSetting<string>({
  id: "page.colour", reach: "app", default: "default", parse: colour,
  label: "Page colour", tab: "appearance", group: "Personal colours", order: 21,
  keywords: ["page", "colour", "color", "paper"],
  control: { kind: "custom", render: ({ value, set }) => createElement(ColourControl, {
    value: String(value), set: (v) => set(v), label: "Page colour", token: "--page",
  }) },
});

export const deskColour = defineSetting<string>({
  id: "desk.colour", reach: "app", default: "default", parse: colour,
  label: "Desk colour", tab: "appearance", group: "Personal colours", order: 22,
  keywords: ["desk", "background", "colour", "color"],
  control: { kind: "custom", render: ({ value, set }) => createElement(ColourControl, {
    value: String(value), set: (v) => set(v), label: "Desk colour", token: "--desk",
  }) },
});

export const pageWhiteInDark = defineSetting<boolean>({
  id: "page.whiteInDark", reach: "app", default: false,
  parse: (raw) => typeof raw === "boolean" ? raw : undefined,
  label: "Keep the page white in dark mode", tab: "appearance", group: "Personal colours", order: 23,
  control: { kind: "toggle" },
});

export const textScale = defineSetting<number>({
  id: "text.scale", reach: "app", default: 1,
  parse: (raw) => {
    const value = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
    return [0.9, 1, 1.1, 1.2].includes(value) ? value : undefined;
  },
  label: "Interface text size", tab: "appearance", group: "Personal colours", order: 24,
  keywords: ["text", "size", "scale"],
  control: { kind: "custom", render: ({ value, set }) => createElement(Dropdown<string>, {
    label: "Interface text size", value: String(value),
    options: [
      { value: "0.9", label: "Smaller" }, { value: "1", label: "Default" }, { value: "1.1", label: "Larger" }, { value: "1.2", label: "Largest" },
    ],
    onChange: (next) => set(Number(next)),
  }) },
});

export const density = defineSetting<AppearanceControls["density"]>({
  id: "appearance.density", reach: "app", default: "regular",
  parse: (raw) => raw === "compact" || raw === "regular" || raw === "roomy" ? raw : undefined,
  label: "Interface density", tab: "appearance", group: "Personal colours", order: 25,
  control: { kind: "choice", options: [
    { value: "compact", label: "Compact" }, { value: "regular", label: "Regular" }, { value: "roomy", label: "Roomy" },
  ] },
});

export function applyAppearanceExtras(root: HTMLElement, theme = root.dataset.theme): void {
  for (const token of ["--page-text", "--page-muted", "--page-scheme"]) root.style.removeProperty(token);
  applyLook(root, resolveLook(readSetting(lookId)), theme === "dark" || theme === "light" ? theme : "system");
  const values: AppearanceControls = {
    accent: readSetting(accent), page: readSetting(pageColour), desk: readSetting(deskColour),
    whiteInDark: readSetting(pageWhiteInDark), scale: readSetting(textScale), density: readSetting(density),
  };
  const dark = theme === "dark" || (theme !== "light" && typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches);
  applyAppearanceControls(root, values, dark, root.style.getPropertyValue("--paper"));
}

const apply = () => { if (typeof document !== "undefined") applyAppearanceExtras(document.documentElement); };
apply();
onSettingsChange(() => queueMicrotask(apply));
if (typeof matchMedia === "function") matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => setTimeout(() => {
  apply();
  repaintCustomTints();
}));
