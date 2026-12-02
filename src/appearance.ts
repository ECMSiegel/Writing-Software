import { paintCustomTints } from "./looks/controls";
import { applyLook, resolveLook } from "./looks/looks";
import { applyAppearanceExtras } from "./settings/defs/appearance-extra";
import { lookId } from "./settings/defs/look";
import { onSettingsChange, readSetting } from "./settings/store";

export type Theme = "system" | "light" | "dark";
export type Palette = "plain" | "color";
export const SWATCHES = [
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "indigo",
  "purple",
] as const;
export type Swatch = (typeof SWATCHES)[number] | `#${string}`;
const CUSTOM_SWATCH = /^#[0-9a-f]{6}$/i;
export function isSwatch(value: unknown): value is Swatch {
  return typeof value === "string" && (SWATCHES.includes(value as (typeof SWATCHES)[number]) || CUSTOM_SWATCH.test(value));
}
export type SectionColours = {
  manuscript: Swatch;
  fragments: Swatch;
  research: Swatch;
};
export const defaultSectionColours: SectionColours = {
  manuscript: "blue",
  fragments: "green",
  research: "orange",
};
export type Appearance = {
  theme: Theme;
  palette: Palette;
  sections: SectionColours;
};

export const APPEARANCE_KEY = "folio.workspace.appearance";
export const defaultAppearance: Appearance = {
  theme: "system",
  palette: "plain",
  sections: defaultSectionColours,
};

export function parseAppearance(raw: string | null): Appearance {
  let data: unknown = null;
  try {
    data = raw === null ? null : JSON.parse(raw);
  } catch {
    data = null;
  }
  const value =
    data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : {};
  const rawSections =
    value.sections && typeof value.sections === "object" && !Array.isArray(value.sections)
      ? (value.sections as Record<string, unknown>)
      : {};
  return {
    theme:
      value.theme === "light" || value.theme === "dark" || value.theme === "system"
        ? value.theme
        : defaultAppearance.theme,
    palette:
      value.palette === "plain" || value.palette === "color"
        ? value.palette
        : defaultAppearance.palette,
    sections: {
      manuscript: isSwatch(rawSections.manuscript)
        ? rawSections.manuscript
        : defaultSectionColours.manuscript,
      fragments: isSwatch(rawSections.fragments)
        ? rawSections.fragments
        : defaultSectionColours.fragments,
      research: isSwatch(rawSections.research)
        ? rawSections.research
        : defaultSectionColours.research,
    },
  };
}

export function readAppearance(store: Pick<Storage, "getItem">): Appearance {
  try {
    return parseAppearance(store.getItem(APPEARANCE_KEY));
  } catch {
    return { ...defaultAppearance };
  }
}

export function writeAppearance(
  store: Pick<Storage, "setItem">,
  value: Appearance,
): void {
  try {
    store.setItem(APPEARANCE_KEY, JSON.stringify(value));
  } catch {
    // Storage can be blocked; the choice then lasts until the app closes.
  }
}

export function applyAppearance(
  root: { dataset: DOMStringMap; style?: Pick<CSSStyleDeclaration, "setProperty" | "removeProperty"> },
  value: Appearance,
): void {
  if (value.theme === "system") delete root.dataset.theme;
  else root.dataset.theme = value.theme;
  if (value.palette === "plain") delete root.dataset.palette;
  else root.dataset.palette = value.palette;
  for (const section of ["manuscript", "fragments", "research"] as const) {
    const attr = `tint${section[0].toUpperCase()}${section.slice(1)}`;
    const swatch = value.sections[section];
    if (CUSTOM_SWATCH.test(swatch)) {
      delete root.dataset[attr];
    } else {
      root.style?.removeProperty(`--tint-${section}`);
      if (swatch === defaultSectionColours[section]) delete root.dataset[attr];
      else root.dataset[attr] = swatch;
    }
  }
  // Custom hexes are painted for the mode showing; the Mac light/dark listener repaints them.
  paintCustomTints(root, value.sections, value.theme);
  // The chosen look goes on last: it may set its own mode and colours over the above.
  applyLook(root, resolveLook(readSetting(lookId)), value.theme);
  if (typeof HTMLElement !== "undefined" && root instanceof HTMLElement) applyAppearanceExtras(root, root.dataset.theme);
}

// Not through the settings list: defs/appearance.ts imports this file, and a cycle would break at load.
function storedTheme(): Theme {
  try {
    return readAppearance(localStorage).theme;
  } catch {
    return "system";
  }
}

/** Re-apply the look whenever Settings changes it. Returns the stop function. */
export function watchLook(root: Parameters<typeof applyAppearance>[0]): () => void {
  let shown = readSetting(lookId);
  return onSettingsChange(() => {
    const id = readSetting(lookId);
    if (id === shown) return;
    shown = id;
    applyLook(root, resolveLook(id), storedTheme());
  });
}
if (typeof document !== "undefined") watchLook(document.documentElement);

export function nextTheme(
  current: Theme,
  systemDark: boolean,
): "light" | "dark" {
  const effective = current === "system" ? (systemDark ? "dark" : "light") : current;
  return effective === "dark" ? "light" : "dark";
}
