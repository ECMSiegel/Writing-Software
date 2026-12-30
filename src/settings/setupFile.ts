import { allSettings, readSetting, resetSetting, writeSetting } from "./store";
import { checkOverrides, getShortcutOverrides, setShortcutOverrides } from "../shortcuts/store";
import { BUILT_IN_LOOKS } from "../looks/builtin";
import { customLooks, deleteCustomLook, parseLook, saveCustomLook, storedCustomLooks, type Look } from "../looks/looks";
import { readTemplates, writeTemplates, TEMPLATES_CHANGED_EVENT } from "../app/sessionState";
import type { WritingTemplate } from "../templates";
import { exportTemplateFile, isObject, readEnvelope, readTemplateFile } from "../templates/templateFile";
import { lookId } from "./defs/look";
import { retiredActions, retiredSetting } from "./retired";

const FORMAT = "personal-word-setup";
const FIELDS = ["format", "version", "settings", "shortcuts", "looks", "templates"];
/** Larger than a look file may be: a setup also holds every template of one's own. */
export const MAX_SETUP_BYTES = 10_000_000;
/** The looks, which travel in their own list. Settings that only draw buttons hold nothing and are left out too. */
const NOT_IN_SETUP = new Set(["look.custom"]);
/** A path on one Mac: a setup file never carries it, and one that names it (0.7.0 wrote it) changes nothing. */
const NEVER_IN_SETUP = new Set(["backup.folder"]);

export type SetupResult = { ok: true } | { ok: false; reason: string };

const setupSettings = () =>
  allSettings().filter((def) => def.reach === "app" && !def.buttonsOnly && !NOT_IN_SETUP.has(def.id) && !NEVER_IN_SETUP.has(def.id));

/** A template as a template file holds it: checked whole, under a fresh id. */
const checkedTemplate = (raw: unknown) => readTemplateFile(exportTemplateFile(raw as WritingTemplate));
/** What a template holds, whatever it is called, written one way: a stored one may leave out what a checked one spells out. */
const insideOf = (template: WritingTemplate) => {
  const checked = checkedTemplate(template);
  return exportTemplateFile({ ...(checked.ok ? checked.template : template), name: "" });
};

/** Own templates this version could not open again, by name: a setup file leaves them out rather than be refused for them. */
export const templatesLeftOut = (): string[] => readTemplates<WritingTemplate>().filter((t) => !checkedTemplate(t).ok).map((t) => t.name);

/** Every app-wide setting, the person's key overrides, their own looks and their own templates. Never a project or a section. */
export function exportSetup(): string {
  const settings: Record<string, unknown> = {};
  for (const def of setupSettings()) settings[def.id] = readSetting(def) ?? null;
  const templates = readTemplates<WritingTemplate>().filter((t) => checkedTemplate(t).ok).map(({ id: _id, ...rest }) => rest);
  return JSON.stringify(
    // No templates, no such part: a version from before templates travelled can then still load the file.
    { format: FORMAT, version: 1, settings, shortcuts: getShortcutOverrides(), looks: storedCustomLooks(), ...(templates.length ? { templates } : {}) },
    null,
    2,
  );
}

/** Check the whole file first; only when every part is good is anything changed. `retired` is an argument for tests. */
export function importSetup(text: string, retired: ReadonlySet<string> = retiredActions): SetupResult {
  const read = readEnvelope(text, FORMAT, "setup", MAX_SETUP_BYTES);
  if (!read.ok) return read;
  const { parsed } = read;
  const extra = Object.keys(parsed).find((key) => !FIELDS.includes(key));
  if (extra) return { ok: false, reason: `The setup file has a part Writing Software does not know (${extra}).` };
  if (!isObject(parsed.settings) || !isObject(parsed.shortcuts) || !Array.isArray(parsed.looks)
    || (parsed.templates !== undefined && !Array.isArray(parsed.templates))) {
    return { ok: false, reason: "The setup file is missing a part." };
  }

  const known = new Map(setupSettings().map((def) => [def.id, def]));
  const writes: (() => void)[] = [];
  for (const [id, value] of Object.entries(parsed.settings)) {
    const def = known.get(id);
    if (!def) {
      if (NEVER_IN_SETUP.has(id)) {
        if (value !== null && typeof value !== "string") {
          const label = allSettings().find((d) => d.id === id)?.label ?? id;
          return { ok: false, reason: `The value for ${label} (${id}) is not usable.` };
        }
        continue;
      }
      // A live setting always wins, a project's too (a setup never holds one); a retired one (retired.ts) is checked, then dropped.
      const wasUsable = allSettings().some((d) => d.id === id) ? undefined : retiredSetting(id);
      if (!wasUsable) return { ok: false, reason: `The setup file names a setting this version does not have (${id}).` };
      if (!wasUsable(value)) return { ok: false, reason: `The value for ${id} is not usable.` };
      continue;
    }
    if (value === null && def.default === null) { writes.push(() => resetSetting(def)); continue; }
    const ok = value === null ? undefined : def.parse(value);
    if (ok === undefined) return { ok: false, reason: `The value for ${def.label} (${id}) is not usable.` };
    writes.push(() => writeSetting(def, ok));
  }

  // A look whose id the person already uses for a different look is kept under a fresh id; an identical one is skipped.
  const looks: Look[] = [];
  // As stored: a look the list shows as "<name> 2" still matches the same look in an older setup file.
  const have = [...storedCustomLooks()];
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

  // A template the person already has is skipped; a different one of the same name gets a number, as a look does.
  const own = readTemplates<WritingTemplate>();
  const templates = [...own];
  for (const raw of (parsed.templates ?? []) as unknown[]) {
    const checked = isObject(raw) ? checkedTemplate(raw) : { ok: false as const, reason: "A template in the setup file is not usable." };
    if (!checked.ok) return checked;
    const { template } = checked;
    const { name } = template;
    const numbered = (t: WritingTemplate) => t.name === name || (t.name.startsWith(`${name} `) && /^\d+$/.test(t.name.slice(name.length + 1)));
    if (templates.some((t) => numbered(t) && insideOf(t) === insideOf(template))) continue;
    for (let n = 2; templates.some((t) => t.name === template.name); n++) template.name = `${name} ${n}`;
    templates.push(template);
  }

  // The keys are a saved set, checked by the rule for stored keys and key files: as one whole (a swapped pair is fine,
  // order never matters), and a key held from before a newer default, or before Redo took it, is kept.
  const { kept: keys, refused } = checkOverrides(parsed.shortcuts, retired);
  if (refused.length) return { ok: false, reason: `The shortcut for ${refused[0].replace(": action or shortcut is", " is")}` };

  // The chosen look follows a look kept under a fresh id; a look that does not exist falls back to Default.
  const chosen = parsed.settings[lookId.id];
  const moved = typeof chosen === "string" ? remap.get(chosen) ?? chosen : undefined;
  if (moved !== undefined) {
    const exists = [...BUILT_IN_LOOKS, ...have].some((l) => l.id === moved);
    writes.push(() => writeSetting(lookId, exists ? moved : lookId.default));
  }
  // First, as a full store may refuse it: then nothing at all is changed.
  if (templates.length > own.length && !storeTemplates(templates)) return { ok: false, reason: "There is no room left to keep its templates." };
  for (const write of writes) write();
  for (const look of looks) saveCustomLook(look);
  setShortcutOverrides(keys);
  return { ok: true };
}

/** False when the store did not take them. */
function storeTemplates(templates: WritingTemplate[]): boolean {
  writeTemplates(templates);
  if (readTemplates().length !== templates.length) return false;
  globalThis.dispatchEvent?.(new Event(TEMPLATES_CHANGED_EVENT));
  return true;
}

export type UndoResult = { ok: true } | { ok: false; reason: string };

/**
 * Undo for a load: put back the setup taken just before it (own looks and templates are left out: they are all still there),
 * then delete only the looks and templates that load added. If the setup cannot be put back, nothing more is changed.
 */
export function makeUndo(before: string, added: string[], addedTemplates: string[] = []): () => UndoResult {
  return () => {
    const back = importSetup(before);
    if (!back.ok) return { ok: false, reason: `Undo could not put the setup back, so nothing more was changed. ${back.reason}` };
    for (const id of added) if (customLooks().some((l) => l.id === id)) deleteCustomLook(id);
    if (addedTemplates.length) storeTemplates(readTemplates<WritingTemplate>().filter((t) => !addedTemplates.includes(t.id)));
    return { ok: true };
  };
}

/** Load a setup at once and hand back an Undo that restores the setup exactly as it was just before. */
export function loadSetup(text: string): ({ ok: true; undo: () => UndoResult }) | { ok: false; reason: string } {
  const before = JSON.stringify({ ...JSON.parse(exportSetup()), looks: [], templates: [] });
  const had = new Set(customLooks().map((l) => l.id));
  const hadTemplates = new Set(readTemplates<WritingTemplate>().map((t) => t.id));
  const result = importSetup(text);
  if (!result.ok) return result;
  const added = customLooks().map((l) => l.id).filter((id) => !had.has(id));
  return { ok: true, undo: makeUndo(before, added, readTemplates<WritingTemplate>().map((t) => t.id).filter((id) => !hadTemplates.has(id))) };
}
