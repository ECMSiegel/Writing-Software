import { defineSetting, readSetting, writeSetting } from "../settings/store";
import { BUILT_IN_LOOKS } from "./builtin";

export const LOOK_TOKENS = [
  "--paper", "--surface", "--sidebar", "--line", "--text", "--muted",
  "--accent-plain", "--selection", "--page", "--desk", "--type-scale", "--density",
] as const;
export type LookToken = (typeof LOOK_TOKENS)[number];
export type LookBase = "auto" | "light" | "dark";
export type Look = {
  id: string;
  name: string;
  base: LookBase;
  tokens: Partial<Record<LookToken, string>>;
};
export { BUILT_IN_LOOKS };

/** The two number tokens, with the range each may take (type never below today's 12 px). */
const NUMBER_RANGE: Partial<Record<LookToken, [number, number]>> = {
  "--type-scale": [1, 1.4],
  "--density": [0.8, 1.4],
};
/** Words a colour token may be besides a colour. */
const KEYWORDS = ["transparent"];
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FUNCTIONAL = /^(?:rgb|rgba|hsl|hsla)\(\s*[\d.]+%?(?:\s*,\s*[\d.]+%?){2,3}\s*\)$/i;

function parseValue(token: LookToken, value: unknown): string | null {
  const range = NUMBER_RANGE[token];
  if (range) {
    const text = typeof value === "number" ? String(value) : value;
    if (typeof text !== "string" || !/^\d+(\.\d+)?$/.test(text.trim())) return null;
    const n = Number(text);
    return n >= range[0] && n <= range[1] ? String(n) : null;
  }
  if (typeof value !== "string") return null;
  const text = value.trim();
  return HEX.test(text) || FUNCTIONAL.test(text) || KEYWORDS.includes(text) ? text : null;
}

/** A look from untrusted data (a stored list, a look file); null when anything in it is wrong. */
export function parseLook(raw: unknown): Look | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(r.id)) return null;
  if (typeof r.name !== "string" || !r.name.trim() || r.name.length > 40) return null;
  if (r.base !== "auto" && r.base !== "light" && r.base !== "dark") return null;
  if (!r.tokens || typeof r.tokens !== "object" || Array.isArray(r.tokens)) return null;
  const tokens: Partial<Record<LookToken, string>> = {};
  for (const [key, value] of Object.entries(r.tokens as Record<string, unknown>)) {
    if (!(LOOK_TOKENS as readonly string[]).includes(key)) return null;
    const ok = parseValue(key as LookToken, value);
    if (ok === null) return null;
    tokens[key as LookToken] = ok;
  }
  return { id: r.id, name: r.name.trim(), base: r.base, tokens };
}

function parseList(raw: unknown): Look[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  // One bad entry is dropped, not the whole list.
  return raw.map(parseLook).filter((l): l is Look => l !== null && !builtIn(l.id));
}
const builtIn = (id: string) => BUILT_IN_LOOKS.some((l) => l.id === id);

/** Custom looks, kept in folio.workspace.looks as a JSON list. */
const custom = defineSetting<Look[]>({
  id: "look.custom",
  reach: "app",
  default: [],
  parse: parseList,
  label: "Custom looks",
  tab: "appearance",
  group: "Look",
  control: { kind: "custom", render: () => null },
  legacy: {
    key: "folio.workspace.looks",
    read: (raw) => {
      try {
        return parseList(JSON.parse(raw ?? "null"));
      } catch {
        return undefined;
      }
    },
    write: (value) => JSON.stringify(value),
  },
});
export function customLooks(): Look[] {
  return readSetting(custom);
}
/** False (nothing stored) when the look is invalid or its id belongs to a built-in look. */
export function saveCustomLook(look: Look): boolean {
  const ok = parseLook(look);
  if (!ok || builtIn(ok.id)) return false;
  writeSetting(custom, (list) => [...list.filter((l) => l.id !== ok.id), ok]);
  return true;
}
export function deleteCustomLook(id: string): void {
  writeSetting(custom, (list) => list.filter((l) => l.id !== id));
}
export function resolveLook(id: string): Look {
  return BUILT_IN_LOOKS.find((l) => l.id === id) ?? customLooks().find((l) => l.id === id) ?? BUILT_IN_LOOKS[0];
}

type LookRoot = {
  dataset: DOMStringMap;
  style?: Pick<CSSStyleDeclaration, "setProperty" | "removeProperty">;
};

/**
 * Paint a look over the base appearance: its tokens become inline custom properties on the root,
 * and a light or dark look sets the mode. The default look clears all of that and gives the mode
 * back to the person's Theme choice (`theme`).
 */
export function applyLook(root: LookRoot, look: Look, theme: "system" | "light" | "dark" = "system"): void {
  for (const token of LOOK_TOKENS) root.style?.removeProperty(token);
  for (const token of LOOK_TOKENS) {
    const value = look.tokens[token];
    if (value !== undefined) root.style?.setProperty(token, value);
  }
  const mode = look.base === "auto" ? theme : look.base;
  if (mode === "system") delete root.dataset.theme;
  else root.dataset.theme = mode;
}
