// Keyboard chords: parsing a key event, showing a chord, comparing two chords.
// `meta` is the app's primary key: Command on a Mac, Control everywhere else.
import { isMacPlatform } from "./platform";

export type Chord = {
  key: string;
  meta?: boolean;
  shift?: boolean;
  alt?: boolean;
  ctrl?: boolean;
};

const KEY_NAMES: Record<string, string> = {
  Enter: "↩",
  Tab: "⇥",
  Escape: "⎋",
  Backspace: "⌫",
  Delete: "⌦",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  " ": "Space",
};

// The named keys whose word off the Mac is not the key's own name.
const WORDS: Record<string, string> = {
  Escape: "Esc",
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  " ": "Space",
};

const MODIFIER_KEYS = new Set(["Meta", "Shift", "Alt", "AltGraph", "Control"]);

type KeyLike = Pick<
  KeyboardEvent,
  "key" | "code" | "metaKey" | "shiftKey" | "altKey" | "ctrlKey"
> & Partial<Pick<KeyboardEvent, "getModifierState">>;

/** The pressed key, lower-cased; with Alt held, read from the physical key
 * because macOS turns Alt+letter into a symbol. */
function eventKey(event: KeyLike): string {
  const code = event.code ?? "";
  if (event.altKey && /^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
  if (event.altKey && /^Digit[0-9]$/.test(code)) return code.slice(5);
  if (event.shiftKey && /^Digit[0-9]$/.test(code)) return code.slice(5);
  return event.key.length === 1 ? event.key.toLowerCase() : event.key;
}

/** True while only a modifier key is down (nothing to record yet). */
export function isModifierOnly(event: Pick<KeyboardEvent, "key">): boolean {
  return MODIFIER_KEYS.has(event.key);
}

/** Off the Mac, Control is the primary key and the Windows key is ignored. */
export function parseChord(event: KeyLike, mac = isMacPlatform()): Chord {
  // AltGr types a character ("@", "ś"). A browser may report it as Ctrl+Alt too, which it is not.
  if (!mac && event.ctrlKey && event.altKey && event.getModifierState?.("AltGraph")) return { key: event.key };
  const chord: Chord = { key: eventKey(event) };
  if (mac ? event.metaKey : event.ctrlKey) chord.meta = true;
  if (event.shiftKey) chord.shift = true;
  if (event.altKey) chord.alt = true;
  if (mac && event.ctrlKey) chord.ctrl = true;
  return chord;
}

/** "⇧⌘F" on a Mac (control, option, shift, command); "Ctrl+Shift+F" elsewhere. A chord saved with both
 *  Command and Control on a Mac needs the Windows key there, and says so. */
export function formatChord(c: Chord, mac = isMacPlatform()): string {
  const key = (mac ? KEY_NAMES : WORDS)[c.key] ?? (c.key.length === 1 ? c.key.toUpperCase() : c.key);
  if (!mac) {
    return [(c.meta || c.ctrl) && "Ctrl", c.meta && c.ctrl && "Win", c.alt && "Alt", c.shift && "Shift", key]
      .filter(Boolean)
      .join("+");
  }
  return `${c.ctrl ? "⌃" : ""}${c.alt ? "⌥" : ""}${c.shift ? "⇧" : ""}${c.meta ? "⌘" : ""}${key}`;
}

export function sameChord(a: Chord, b: Chord): boolean {
  return (
    a.key.toLowerCase() === b.key.toLowerCase() &&
    !!a.meta === !!b.meta &&
    !!a.shift === !!b.shift &&
    !!a.alt === !!b.alt &&
    !!a.ctrl === !!b.ctrl
  );
}

/** Shape check for a chord read from storage. */
export function isChord(value: unknown): value is Chord {
  if (!value || typeof value !== "object") return false;
  const c = value as Record<string, unknown>;
  if (typeof c.key !== "string" || c.key.length === 0) return false;
  return (["meta", "shift", "alt", "ctrl"] as const).every(
    (m) => c[m] === undefined || typeof c[m] === "boolean",
  );
}
