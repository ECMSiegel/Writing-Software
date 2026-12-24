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
  /** The day version when `darkTokens` is there, else the only version. */
  tokens: Partial<Record<LookToken, string>>;
  /** Night version of a look with base "auto"; the look then follows Theme and the Mac. */
  darkTokens?: Partial<Record<LookToken, string>>;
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
  const tokens = parseTokens(r.tokens);
  if (!tokens) return null;
  const look: Look = { id: r.id, name: r.name.trim(), base: r.base, tokens };
  if (r.darkTokens !== undefined) {
    const dark = parseTokens(r.darkTokens);
    if (!dark) return null;
    look.darkTokens = dark;
  }
  return look;
}

function parseTokens(raw: unknown): Look["tokens"] | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const tokens: Look["tokens"] = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!(LOOK_TOKENS as readonly string[]).includes(key)) return null;
    const ok = parseValue(key as LookToken, value);
    if (ok === null) return null;
    tokens[key as LookToken] = ok;
  }
  return tokens;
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
/** `name`, or "<name> 2", "<name> 3" ... until it is not in `taken` (lower-cased names); at most 40 letters. */
export function freeLookName(name: string, taken: ReadonlySet<string>): string {
  let free = name;
  for (let n = 2; taken.has(free.toLowerCase()); n++) free = `${name.slice(0, 40 - String(n).length - 1)} ${n}`;
  return free;
}
/** The custom looks exactly as stored (names not adjusted): for comparing with a look from a file. */
export function storedCustomLooks(): Look[] {
  return readSetting(custom);
}
/** The custom looks. One whose name a built-in look or an earlier custom look already uses (any case;
 *  an older app could keep a second "Default") reads as "<name> 2" and so on; what is stored is not rewritten. */
export function customLooks(): Look[] {
  const taken = new Set(BUILT_IN_LOOKS.map((l) => l.name.toLowerCase()));
  return readSetting(custom).map((look) => {
    const name = freeLookName(look.name, taken);
    taken.add(name.toLowerCase());
    return name === look.name ? look : { ...look, name };
  });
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
type Theme = "system" | "light" | "dark";

/** True for a look with one version (Paper, Sepia): it sets light or dark itself and wins over Theme. */
export const lookSetsTheme = (look: Look): boolean => look.base !== "auto";

/** The mode the Mac title bar takes: the look's own, else the Theme choice; null hands it to macOS. */
export function lookWindowTheme(look: Look, theme: Theme): "light" | "dark" | null {
  const mode = look.base === "auto" ? theme : look.base;
  return mode === "system" ? null : mode;
}

const macIsDark = () => typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;

/** The version of a look that shows now: its night tokens when the mode is dark, else its day ones. */
function tokensFor(look: Look, theme: Theme): Look["tokens"] {
  if (!look.darkTokens || look.base !== "auto") return look.tokens;
  const dark = theme === "system" ? macIsDark() : theme === "dark";
  return dark ? look.darkTokens : look.tokens;
}

// A look with two versions under System must change when the Mac does, which CSS cannot do for
// inline tokens: remember the last paint and repeat it on the Mac's change.
let lastPaint: { root: LookRoot; look: Look; theme: Theme } | null = null;
let watchingMac = false;
function followMac() {
  if (watchingMac || typeof matchMedia !== "function") return;
  watchingMac = true;
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (lastPaint && lastPaint.theme === "system" && lastPaint.look.darkTokens) {
      applyLook(lastPaint.root, lastPaint.look, "system");
    }
  });
}

/**
 * Paint a look over the base appearance: its tokens become inline custom properties on the root,
 * and a one-version look sets the mode. The default look and looks with a day and a night version
 * give the mode back to the person's Theme choice (`theme`).
 */
export function applyLook(root: LookRoot, look: Look, theme: Theme = "system"): void {
  lastPaint = { root, look, theme };
  const tokens = tokensFor(look, theme);
  root.dataset.look = look.id;
  if (look.darkTokens && tokens === look.darkTokens) root.dataset.lookNight = "";
  else delete root.dataset.lookNight;
  for (const token of LOOK_TOKENS) root.style?.removeProperty(token);
  for (const token of LOOK_TOKENS) {
    const value = tokens[token];
    if (value !== undefined) root.style?.setProperty(token, value);
  }
  // The dark blocks fix --page and --desk; a look that only names --paper or --surface keeps those.
  if (tokens["--paper"] !== undefined && tokens["--page"] === undefined) root.style?.setProperty("--page", "var(--paper)");
  if (tokens["--surface"] !== undefined && tokens["--desk"] === undefined) root.style?.setProperty("--desk", "var(--surface)");
  const mode = look.base === "auto" ? theme : look.base;
  if (mode === "system") delete root.dataset.theme;
  else root.dataset.theme = mode;
  if (look.darkTokens && theme === "system") followMac();
  // The Mac title bar follows what is shown (App.tsx hands it the Theme choice alone, which this overrides).
  void import("../storage").then(({ desktop }) => {
    if (!desktop || lastPaint?.look !== look) return;
    return import("@tauri-apps/api/window").then(({ getCurrentWindow }) =>
      getCurrentWindow().setTheme(lookWindowTheme(look, theme)));
  }).catch(() => {});
}
