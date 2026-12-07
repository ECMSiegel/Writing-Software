import { allSettings, readSetting, resetSetting, writeSetting } from "./store";
import { allActions } from "../actions/registry";
import { chordProblem, getShortcutOverrides, setShortcutOverrides, type ShortcutOverrides } from "../shortcuts/store";
import { isChord } from "../shortcuts/chords";
import { BUILT_IN_LOOKS } from "../looks/builtin";
import { customLooks, deleteCustomLook, parseLook, saveCustomLook, type Look } from "../looks/looks";
import { MAX_FILE_BYTES } from "../templates/templateFile";
import { lookId } from "./defs/look";

const FORMAT = "personal-word-setup";
const FIELDS = ["format", "version", "settings", "shortcuts", "looks"];
/** Settings that only draw buttons (they hold nothing), and the looks, which travel in their own list. */
const NOT_IN_SETUP = new Set(["look.custom", "setup.file", "look.file", "template.file"]);

export type SetupResult = { ok: true; applied: number } | { ok: false; reason: string };

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const setupSettings = () => allSettings().filter((def) => def.reach === "app" && !NOT_IN_SETUP.has(def.id));

/** Every app-wide setting, the person's key overrides and their own looks. Never a project, a section or a template. */
export function exportSetup(): string {
  const settings: Record<string, unknown> = {};
  for (const def of setupSettings()) settings[def.id] = readSetting(def) ?? null;
  return JSON.stringify(
    { format: FORMAT, version: 1, settings, shortcuts: getShortcutOverrides(), looks: customLooks() },
    null,
    2,
  );
}

/** A setup saved before general.launch names general.restoreTabs (true = tabs, false = projects): read it as general.launch. */
function launchFromLegacy(settings: Record<string, unknown>): Record<string, unknown> {
  const { "general.restoreTabs": restore, ...rest } = settings;
  if (restore === true) return { "general.launch": "tabs", ...rest };
  if (restore === false) return { "general.launch": "projects", ...rest };
  return settings;
}

/** Settings that no longer exist (the Smart quotes box and the Selection bar). A setup that still names one is accepted and the value dropped; nothing stored is touched. */
const RETIRED: Record<string, (value: unknown) => boolean> = {
  "typing.smart": (value) => typeof value === "boolean",
  "toolbar.mode": (value) => value === "bar" || value === "selection",
};

/** Check the whole file first; only when every part is good is anything changed. */
export function importSetup(text: string): SetupResult {
  if (text.length > MAX_FILE_BYTES) return { ok: false, reason: "The setup file is over 1 MB." };
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return { ok: false, reason: "The setup file is not valid JSON." }; }
  if (!isObject(parsed) || parsed.format !== FORMAT) return { ok: false, reason: "This is not a Personal Word setup file." };
  if (typeof parsed.version === "number" && parsed.version > 1) return { ok: false, reason: "This setup was saved by a newer version of Personal Word." };
  if (parsed.version !== 1) return { ok: false, reason: "This setup file has an unknown version." };
  const extra = Object.keys(parsed).find((key) => !FIELDS.includes(key));
  if (extra) return { ok: false, reason: `The setup file has a part Personal Word does not know (${extra}).` };
  if (!isObject(parsed.settings) || !isObject(parsed.shortcuts) || !Array.isArray(parsed.looks)) {
    return { ok: false, reason: "The setup file is missing a part." };
  }

  const known = new Map(setupSettings().map((def) => [def.id, def]));
  const writes: (() => void)[] = [];
  for (const [id, value] of Object.entries(launchFromLegacy(parsed.settings))) {
    const retired = RETIRED[id];
    if (retired) {
      if (!retired(value)) return { ok: false, reason: `The value for ${id} is not usable.` };
      continue;
    }
    const def = known.get(id);
    if (!def) return { ok: false, reason: `The setup file names a setting this version does not have (${id}).` };
    if (value === null && def.default === null) { writes.push(() => resetSetting(def)); continue; }
    const ok = value === null ? undefined : def.parse(value);
    if (ok === undefined) return { ok: false, reason: `The value for ${def.label} (${id}) is not usable.` };
    writes.push(() => writeSetting(def, ok));
  }

  // A look whose id the person already uses for a different look is kept under a fresh id; an identical one is skipped.
  const looks: Look[] = [];
  const have = [...customLooks()];
  const remap = new Map<string, string>();
  for (const raw of parsed.looks) {
    const look = parseLook(raw);
    if (!look || BUILT_IN_LOOKS.some((l) => l.id === look.id)) return { ok: false, reason: "A look in the setup file is not allowed." };
    const same = have.find((l) => l.id === look.id);
    if (same && JSON.stringify(same) === JSON.stringify(look)) continue;
    let id = look.id;
    const taken = new Set([...BUILT_IN_LOOKS, ...have].map((l) => l.id));
    for (let n = 2; taken.has(id); n++) id = `${look.id.slice(0, 58)}-${n}`;
    if (id !== look.id) remap.set(look.id, id);
    const kept = { ...look, id };
    looks.push(kept);
    have.push(kept);
  }

  // Gather every override first, then check each against the finished set: a swapped pair is fine, order never matters.
  const actions = new Map(allActions().map((a) => [a.id, a]));
  const keys: ShortcutOverrides = {};
  for (const [id, chord] of Object.entries(parsed.shortcuts)) {
    const action = actions.get(id);
    if (!action || action.fixedChord || !isChord(chord)) return { ok: false, reason: `The shortcut for ${id} is not supported.` };
    keys[id] = chord;
  }
  for (const [id, chord] of Object.entries(keys)) {
    const problem = chordProblem(id, chord, keys);
    if (problem) return { ok: false, reason: `The shortcut for ${id}: ${problem}` };
  }

  // The chosen look follows a look kept under a fresh id; a look that does not exist falls back to Default.
  const chosen = parsed.settings[lookId.id];
  const moved = typeof chosen === "string" ? remap.get(chosen) ?? chosen : undefined;
  if (moved !== undefined) {
    const exists = [...BUILT_IN_LOOKS, ...have].some((l) => l.id === moved);
    writes.push(() => writeSetting(lookId, exists ? moved : lookId.default));
  }
  for (const write of writes) write();
  for (const look of looks) saveCustomLook(look);
  setShortcutOverrides(keys);
  return { ok: true, applied: writes.length + looks.length + Object.keys(keys).length };
}

export type UndoResult = { ok: true } | { ok: false; reason: string };

/**
 * Undo for a load: put back the setup taken just before it (its own looks are left out: they are all still there),
 * then delete only the looks that load added. If the setup cannot be put back, nothing more is changed.
 */
export function makeUndo(before: string, added: string[]): () => UndoResult {
  return () => {
    const back = importSetup(before);
    if (!back.ok) return { ok: false, reason: `Undo could not put the setup back, so nothing more was changed. ${back.reason}` };
    for (const id of added) if (customLooks().some((l) => l.id === id)) deleteCustomLook(id);
    return { ok: true };
  };
}

/** Load a setup at once and hand back an Undo that restores the setup exactly as it was just before. */
export function loadSetup(text: string): ({ ok: true; undo: () => UndoResult }) | { ok: false; reason: string } {
  const before = JSON.stringify({ ...JSON.parse(exportSetup()), looks: [] });
  const had = new Set(customLooks().map((l) => l.id));
  const result = importSetup(text);
  if (!result.ok) return result;
  const added = customLooks().map((l) => l.id).filter((id) => !had.has(id));
  return { ok: true, undo: makeUndo(before, added) };
}

/** App.tsx shows this as its Notice (with the Undo button) and marks the event handled. */
export const SETUP_NOTICE_EVENT = "personal-word:setup-notice";
export type SetupNotice = { text: string; action?: { label: string; run: () => void } };

/** Send a notice to the app; true when something showed it. */
export function announce(target: EventTarget, notice: SetupNotice): boolean {
  const event = new CustomEvent<SetupNotice>(SETUP_NOTICE_EVENT, { detail: notice, cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}
