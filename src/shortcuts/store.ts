// Shortcut overrides live in one global key (historical folio.* prefix).
import { useSyncExternalStore } from "react";
import { appStorage } from "../app/sessionState";
import { allActions, getAction } from "../actions/registry";
import { retiredActions } from "../settings/retired";
import {
  isChord,
  formatChord,
  parseChord,
  sameChord,
  type Chord,
} from "./chords";
import { isMacPlatform } from "./platform";

export const SHORTCUTS_KEY = "folio.workspace.shortcuts";
export type ActionId = string;
export type ShortcutOverrides = Record<string, Chord>;

const cmd = (key: string, shift = false): Chord => ({
  key,
  meta: true,
  ...(shift ? { shift } : {}),
});

/** Browser and macOS chords that can never be assigned. */
export const RESERVED: Chord[] = [
  cmd("c"),
  cmd("v"),
  cmd("x"),
  cmd("z"),
  cmd("z", true),
  cmd("a"),
  cmd("q"),
  cmd("w"),
  cmd("h"),
  cmd("m"),
  cmd(","),
  cmd("n"),
  cmd("o"),
  cmd("p"),
  cmd("t"),
];

/** What some browser off the Mac keeps for itself, so the page there never sees the press: Chrome the first
 * (a new incognito window), Firefox the second (a new private window). Not refused. */
export const BROWSER_RESERVED: Chord[] = [
  cmd("n", true),
  cmd("p", true),
];

// The person's own chords, read once from storage and shared by every surface.
let current: ShortcutOverrides | null = null;
const listeners = new Set<() => void>();
export function getShortcutOverrides(): ShortcutOverrides {
  if (current) return current;
  try {
    current = readShortcuts(appStorage());
  } catch {
    current = {};
  }
  return current;
}
export function setShortcutOverrides(next: ShortcutOverrides): void {
  current = next;
  try {
    writeShortcuts(appStorage(), next);
  } catch {
    // The shortcuts still work for this session.
  }
  listeners.forEach((l) => l());
}
export function useShortcutOverrides(): ShortcutOverrides {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, getShortcutOverrides);
}

/** Overrides from storage; anything corrupt, unknown, read-only or now refused is dropped. */
export function readShortcuts(
  store: Pick<Storage, "getItem">,
): ShortcutOverrides {
  try {
    const raw: unknown = JSON.parse(store.getItem(SHORTCUTS_KEY) ?? "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return checkOverrides(raw as Record<string, unknown>).kept;
  } catch {
    return {};
  }
}

/** The actions listed in Settings > Shortcuts: every action except those that need a
 * right-clicked target (a key cannot supply one). Fixed ones are listed as not editable. */
export function shortcutActions() {
  return allActions().filter((a) => !a.target);
}

/** What Settings > Shortcuts draws: `shortcutActions()` without the actions that carry
 * `hideFromShortcuts` (colour, highlight and align). Their saved keys still work and still count. */
export function listedShortcutActions() {
  return shortcutActions().filter((a) => !a.hideFromShortcuts);
}

/** The one rule for saved overrides, shared by storage and key-set files: what is kept, and why
 * the rest is refused. Unknown, fixed and target actions and malformed chords are refused; then
 * what chordProblem refuses (bare keys, reserved chords, clashes among rebindable actions), checked
 * against the whole set; keys owned by the editor library or a formatting default are not counted,
 * so overrides saved on them survive and win the press (see resolveChord). An id in `retired` that
 * has no live action is dropped without a refusal (retired.ts). */
export function checkOverrides(
  raw: Record<string, unknown>,
  retired: ReadonlySet<string> = retiredActions,
): {
  kept: ShortcutOverrides;
  refused: string[];
} {
  const kept: ShortcutOverrides = {};
  const refused: string[] = [];
  for (const [id, value] of Object.entries(raw)) {
    const action = getAction(id);
    if (action && !action.fixedChord && !action.target && isChord(value))
      kept[id] = value;
    else if (!action && retired.has(id)) continue; // a removed action: dropped quietly
    else refused.push(`${id}: action or shortcut is not supported.`);
  }
  for (const [id, chord] of Object.entries(kept)) {
    const problem = chordProblem(id, chord, kept, true);
    if (problem) {
      delete kept[id];
      refused.push(`${id}: ${problem}`);
    }
  }
  return { kept, refused };
}

export function writeShortcuts(
  store: Pick<Storage, "setItem">,
  overrides: ShortcutOverrides,
): void {
  try {
    store.setItem(SHORTCUTS_KEY, JSON.stringify(overrides));
  } catch {
    // Storage can be unavailable; the shortcuts still work for this session.
  }
}

export function chordFor(
  id: ActionId,
  overrides: ShortcutOverrides,
): Chord | undefined {
  if (overrides[id]) return overrides[id];
  const action = getAction(id);
  const chord = action?.defaultChord;
  // A formatting default that another action's saved key now holds: no key until given a new one.
  if (
    chord &&
    (action.group === "Format" || action.yieldsKey) &&
    Object.entries(overrides).some(
      ([other, c]) => other !== id && sameChord(folded(c), folded(chord)),
    )
  ) {
    return undefined;
  }
  return chord;
}

/** The action a key press triggers, or null. On a Mac Ctrl counts as Command, as the
 * app's handlers always did; elsewhere a press is read as Command already, and a key saved
 * with Control is matched that way too. Rebindable actions are matched before fixed editor-library ones,
 * so a saved override on a library key keeps running the person's action (independent of the
 * display order of the list). */
export function resolveChord(
  event: Parameters<typeof parseChord>[0],
  overrides: ShortcutOverrides,
): ActionId | null {
  const mac = isMacPlatform();
  const pressed = parseChord(event, mac);
  const held = folded(pressed);
  const actions = allActions();
  // A key the person chose wins over any default, then the other changeable keys, then fixed ones.
  const stored = actions.filter((a) => overrides[a.id]);
  const rest = actions.filter((a) => !overrides[a.id]);
  for (const action of [
    ...stored,
    ...rest.filter((a) => !a.fixedChord),
    ...rest.filter((a) => a.fixedChord),
  ]) {
    const chord = chordFor(action.id, overrides);
    if (chord && (sameChord(chord, pressed) || sameChord(mac ? chord : folded(chord), held)))
      return action.id;
  }
  return null;
}

export function hintFor(id: ActionId, overrides: ShortcutOverrides): string {
  const chord = chordFor(id, overrides);
  return chord ? formatChord(chord) : "";
}

/** Ctrl counts as Command when a press is matched (see resolveChord). */
function folded(chord: Chord): Chord {
  return chord.ctrl && !chord.meta
    ? { ...chord, ctrl: undefined, meta: true }
    : chord;
}

/** Why a chord cannot be given to an action, or null when it can. A chord
 * needs Command, Control or Option (function keys excepted): without one it
 * would swallow ordinary typing. `rebindableOnly` (used when reading saved overrides) ignores
 * clashes with fixed keys and with the default keys of formatting actions (they were fixed
 * editor keys when older overrides were saved, and a stored override is never erased for them). */
export function chordProblem(
  id: ActionId,
  chord: Chord,
  overrides: ShortcutOverrides,
  rebindableOnly = false,
): string | null {
  if (
    !chord.meta &&
    !chord.ctrl &&
    !chord.alt &&
    !/^F\d{1,2}$/.test(chord.key)
  ) {
    return isMacPlatform()
      ? "Add Command, Control or Option to that shortcut."
      : "Add Ctrl or Alt to that shortcut.";
  }
  const f = folded(chord);
  // The web version takes ⌘P for its own Print (useGlobalKeys), so there the browser does not keep it.
  const web = import.meta.env.VITE_FOLIO_HOME === "web";
  if (RESERVED.some((r) => sameChord(folded(r), f) && !(web && sameChord(r, cmd("p"))))) {
    return isMacPlatform() ? "That shortcut is reserved by macOS." : "That shortcut is reserved.";
  }
  // The writing redoes on this key as well (undoMarks.ts, "Mod-y"). On the Mac one given away before is left as it is.
  if (!(isMacPlatform() && rebindableOnly) && id !== "redo" && sameChord(f, cmd("y"))) return `That shortcut is taken by ${getAction("redo")!.label}.`;
  const other = allActions().find((a) => {
    const skip =
      (a.yieldsKey && !overrides[a.id]) ||
      (rebindableOnly &&
        (a.fixedChord || (a.group === "Format" && !overrides[a.id])));
    const chord = a.id !== id && !skip ? chordFor(a.id, overrides) : undefined;
    return !!chord && sameChord(folded(chord), f);
  });
  return other ? `That shortcut is taken by ${other.label}.` : null;
}

export type ShortcutUpdate =
  | { type: "change"; id: ActionId; chord: unknown }
  | { type: "reset"; id: ActionId }
  | { type: "reset-all" }
  | { type: "replace"; shortcuts: unknown };

export type ShortcutUpdateResult = {
  next: ShortcutOverrides;
  applied: number;
  refused: string[];
};

/** Computes, validates, and writes every user-initiated shortcut update by one rule. */
export function updateShortcutSet(
  update: ShortcutUpdate,
  current: ShortcutOverrides = getShortcutOverrides(),
  write: (next: ShortcutOverrides) => void = setShortcutOverrides,
): ShortcutUpdateResult {
  // A newly requested key must also yield to formatting actions' default chords.
  // Saved sets and resets stay lenient so legacy overrides continue to load.
  if (update.type === "change" && isChord(update.chord)) {
    const problem = chordProblem(update.id, update.chord, current);
    if (problem) {
      return {
        next: current,
        applied: 0,
        refused: [`${update.id}: ${problem}`],
      };
    }
  }

  let candidate: Record<string, unknown>;
  if (update.type === "replace") {
    if (
      !update.shortcuts ||
      typeof update.shortcuts !== "object" ||
      Array.isArray(update.shortcuts)
    ) {
      return {
        next: current,
        applied: 0,
        refused: ["The shortcut set must be an object."],
      };
    }
    candidate = update.shortcuts as Record<string, unknown>;
  } else {
    candidate = { ...current };
    if (update.type === "change") candidate[update.id] = update.chord;
    if (update.type === "reset") delete candidate[update.id];
    if (update.type === "reset-all") candidate = {};
  }

  const { kept, refused } = checkOverrides(candidate);
  if (refused.length) return { next: current, applied: 0, refused };
  write(kept);
  return { next: kept, applied: Object.keys(kept).length, refused: [] };
}
