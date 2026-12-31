import { caretColour } from "./surface";
import { createElement } from "react";
import { Dropdown } from "../../components/Dropdown";
import { ColourField } from "../../components/controls/ColourField";
import { applyAppearanceControls, caretOn, HEX, isDark, paperFor, type AppearanceControls } from "../../looks/controls";
import { applyLook, resolveLook } from "../../looks/looks";
import { lookId } from "./look";
import { style } from "./style";
import { defineSetting, onSettingsChange, parseBool, readSetting } from "../store";
import { MACHINE } from "../../machineWord";

const colour = (raw: unknown): string | undefined =>
  raw === "default" || (typeof raw === "string" && HEX.test(raw)) ? raw as string : undefined;
const accentValue = (raw: unknown): string | undefined =>
  raw === "default" || raw === "system" || (typeof raw === "string" && HEX.test(raw)) ? raw as string : undefined;

export const accent = defineSetting<string>({
  id: "accent", reach: "app", default: "default", parse: accentValue,
  help: `The colour of selected and active controls; "System" follows ${import.meta.env.VITE_FOLIO_HOME === "web" ? `your ${MACHINE}` : "macOS"}. With Palette set to Color, it colours only the page.`,
  label: "Accent colour", tab: "appearance", group: "Page and accent colours", order: 20,
  keywords: ["accent", "colour", "color", "system"],
  control: { kind: "custom", render: ({ value, set }) => createElement(ColourField, {
    value: String(value), set: (v) => set(v), label: "Accent colour", token: "--accent-plain", system: true,
  }) },
});

export const pageColour = defineSetting<string>({
  id: "page.colour", reach: "app", default: "default", parse: colour,
  help: "The colour of the page sheets in Page view. Text on them turns dark or light to stay readable.",
  label: "Page colour", tab: "appearance", group: "Page and accent colours", order: 21,
  keywords: ["page", "colour", "color", "paper"],
  control: { kind: "custom", render: ({ value, set }) => createElement(ColourField, {
    value: String(value), set: (v) => set(v), label: "Page colour", token: "--page",
  }) },
});

export const deskColour = defineSetting<string>({
  id: "desk.colour", reach: "app", default: "default", parse: colour,
  help: "The colour around the pages in Page view, and behind an open PDF.",
  label: "Desk colour", tab: "appearance", group: "Page and accent colours", order: 22,
  keywords: ["desk", "background", "colour", "color"],
  control: { kind: "custom", render: ({ value, set }) => createElement(ColourField, {
    value: String(value), set: (v) => set(v), label: "Desk colour", token: "--desk",
  }) },
});

export const pageWhiteInDark = defineSetting<boolean>({
  id: "page.whiteInDark", reach: "app", default: false,
  help: "In dark mode, the pages in Page view stay white with dark text while the rest of the app goes dark. Light mode is not affected.",
  parse: parseBool,
  label: "Keep the page white in dark mode", tab: "appearance", group: "Page and accent colours", order: 23,
  control: { kind: "toggle" },
});

export const textScale = defineSetting<number>({
  id: "text.scale", reach: "app", default: 1,
  parse: (raw) => {
    const value = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
    return [0.9, 1, 1.1, 1.2].includes(value) ? value : undefined;
  },
  label: "Interface text size", tab: "appearance", group: "Font and size", order: 24,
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
  label: "Interface density", tab: "appearance", group: "Font and size", order: 25,
  control: { kind: "choice", options: [
    { value: "compact", label: "Compact" }, { value: "regular", label: "Regular" }, { value: "roomy", label: "Roomy" },
  ] },
});

export function applyAppearanceExtras(root: HTMLElement, theme = root.dataset.theme): void {
  for (const token of ["--page-text", "--page-muted", "--page-scheme", "--comment-hl-selected", "--caret-colour"]) root.style.removeProperty(token);
  applyLook(root, resolveLook(readSetting(lookId)), theme === "dark" || theme === "light" ? theme : "system");
  const values: AppearanceControls = {
    accent: readSetting(accent), page: readSetting(pageColour), desk: readSetting(deskColour),
    whiteInDark: readSetting(pageWhiteInDark), scale: readSetting(textScale), density: readSetting(density),
  };
  if (readSetting(style) === "rounded") root.dataset.style = "rounded";
  else delete root.dataset.style;
  const paper = root.style.getPropertyValue("--paper");
  applyAppearanceControls(root, values, isDark(theme), paper);
  const page = root.style.getPropertyValue("--page").trim();
  const caret = caretOn(readSetting(caretColour), HEX.test(page) ? page : paperFor(isDark(theme), paper));
  if (caret) root.style.setProperty("--caret-colour", caret);
}

const apply = () => { if (typeof document !== "undefined") applyAppearanceExtras(document.documentElement); };
apply();
onSettingsChange(() => queueMicrotask(apply));
if (typeof matchMedia === "function") matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => setTimeout(apply));
