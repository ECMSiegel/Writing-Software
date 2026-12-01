// Shortcut overrides live in one global key (historical folio.* prefix).
import { useSyncExternalStore } from "react";
import { appStorage } from "../app/sessionState";
import { allActions, getAction } from "../actions/registry";
import { isChord, formatChord, parseChord, sameChord, type Chord } from "./chords";

export const SHORTCUTS_KEY = "folio.workspace.shortcuts";
export type ActionId = string;
export type ShortcutOverrides = Record<string, Chord>;

const cmd = (key: string, shift = false): Chord => ({ key, meta: true, ...(shift ? { shift } : {}) });

/** Browser and macOS chords that can never be assigned. */
export const RESERVED: Chord[] = [
  cmd("c"), cmd("v"), cmd("x"), cmd("z"), cmd("z", true), cmd("a"), cmd("q"),
  cmd("w"), cmd("h"), cmd("m"), cmd(","), cmd("n"), cmd("o"), cmd("p"),
  cmd("t"), cmd("b"), cmd("i"), cmd("u"),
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
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    getShortcutOverrides,
  );
}

/** Overrides from storage; anything corrupt, unknown, read-only or now refused is dropped. */
export function readShortcuts(store: Pick<Storage, "getItem">): ShortcutOverrides {
  try {
    const raw: unknown = JSON.parse(store.getItem(SHORTCUTS_KEY) ?? "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out: ShortcutOverrides = {};
    for (const [id, value] of Object.entries(raw)) {
      const action = getAction(id);
      if (action && !action.fixedChord && isChord(value)) {
        out[id] = value;
      }
    }
    // Drop what chordProblem refused before the actions list (bare keys, reserved chords, clashes
    // among rebindable actions); keys fixed by the editor library are not counted, so overrides
    // saved on them survive. Checked against the other stored overrides.
    for (const [id, chord] of Object.entries(out)) {
      if (chordProblem(id, chord, out, true)) delete out[id];
    }
    return out;
  } catch {
    return {};
  }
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

export function chordFor(id: ActionId, overrides: ShortcutOverrides): Chord | undefined {
  return overrides[id] ?? getAction(id)?.defaultChord;
}

/** The action a key press triggers, or null. Ctrl counts as Command, as the
 * app's handlers always did. Rebindable actions are matched before fixed editor-library ones,
 * so a saved override on a library key keeps running the person's action (independent of the
 * display order of the list). */
export function resolveChord(
  event: Parameters<typeof parseChord>[0],
  overrides: ShortcutOverrides,
): ActionId | null {
  const pressed = parseChord(event);
  const folded: Chord = pressed.ctrl && !pressed.meta
    ? { ...pressed, ctrl: undefined, meta: true }
    : pressed;
  const actions = allActions();
  for (const action of [...actions.filter((a) => !a.fixedChord), ...actions.filter((a) => a.fixedChord)]) {
    const chord = chordFor(action.id, overrides);
    if (chord && (sameChord(chord, pressed) || sameChord(chord, folded))) return action.id;
  }
  return null;
}

export function hintFor(id: ActionId, overrides: ShortcutOverrides): string {
  const chord = chordFor(id, overrides);
  return chord ? formatChord(chord) : "";
}

/** Ctrl counts as Command when a press is matched (see resolveChord). */
function folded(chord: Chord): Chord {
  return chord.ctrl && !chord.meta ? { ...chord, ctrl: undefined, meta: true } : chord;
}

/** Why a chord cannot be given to an action, or null when it can. A chord
 * needs Command, Control or Option (function keys excepted): without one it
 * would swallow ordinary typing. `rebindableOnly` (used when reading saved overrides) ignores
 * clashes with fixed editor keys. */
export function chordProblem(
  id: ActionId,
  chord: Chord,
  overrides: ShortcutOverrides,
  rebindableOnly = false,
): string | null {
  if (!chord.meta && !chord.ctrl && !chord.alt && !/^F\d{1,2}$/.test(chord.key)) {
    return "Add Command, Control or Option to that shortcut.";
  }
  const f = folded(chord);
  if (RESERVED.some((r) => sameChord(folded(r), f))) {
    return "That shortcut is reserved by macOS.";
  }
  const other = allActions().find((a) => {
    const chord = a.id !== id && !(rebindableOnly && a.fixedChord) ? chordFor(a.id, overrides) : undefined;
    return !!chord && sameChord(folded(chord), f);
  });
  return other ? `That shortcut is taken by ${other.label}.` : null;
}
