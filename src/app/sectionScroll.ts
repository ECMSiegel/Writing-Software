import { allSettings } from "../settings/registry";
import { readSetting, type SettingDef } from "../settings/store";
import { normalizeOrder } from "../organization/groups";
import type { Entry, Project } from "../model";

/** The id of "Scroll through sections" (master Decision 4). */
export const SCROLL_SETTING_ID = "writing.scrollThroughSections";

/** Whether the project asks for the mode: the only reader of the setting. A withdrawn definition (absent from `defs`) reads false. */
export function scrollWanted(project: Project | null, defs: SettingDef<unknown>[] = allSettings()): boolean {
  const def = defs.find((d) => d.id === SCROLL_SETTING_ID);
  if (!def || !project) return false;
  return readSetting(def, project) === true;
}

/** The sections the mode shows, in sidebar order: Manuscript and custom headers (`normalizeOrder`), kind
 *  "section" only (no fragments), each once; ids with no entry are dropped. Pure: the project is not changed. */
export function scrollSections(project: Project): Entry[] {
  const byId = new Map(project.entries.map((e) => [e.id, e]));
  const seen = new Set<string>();
  const out: Entry[] = [];
  for (const id of normalizeOrder(project)) {
    const e = byId.get(id);
    if (!e || e.kind !== "section" || seen.has(id)) continue;
    seen.add(id);
    out.push(e);
  }
  return out;
}

export type ScrollState = "off" | "inactive" | "paused" | "on";

/** Whether the mode shows now. The first matching row wins (PLAN-SC SC-5): not wanted -> off; not writing or a
 *  version shown -> inactive; two or more writing panes -> paused; the sole writer holds a fragment -> inactive;
 *  else on. Only "on" renders the mode. */
export function scrollState(input: {
  wanted: boolean;
  writing: boolean;
  preview: boolean;
  writingPanes: number;
  activeKind: Entry["kind"] | undefined;
}): ScrollState {
  if (!input.wanted) return "off";
  if (!input.writing || input.preview) return "inactive";
  if (input.writingPanes >= 2) return "paused";
  if (input.activeKind === "fragment") return "inactive";
  return "on";
}
