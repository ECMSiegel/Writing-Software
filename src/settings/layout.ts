import type { SettingDef, TabId } from "./store";

/** The order of the groups on each Settings tab. A group that is not listed here
 *  is drawn after the listed ones, in the order it is met. layout.test.ts pins this table, but a unit
 *  test loads the settings in another order than the app: check the order on the built page. */
export const GROUPS: Record<TabId, string[]> = {
  general: ["Google Drive", "Launch", "New projects", "All my settings"],
  appearance: ["Theme", "Sidebar", "Dock", "Font and size", "Page and accent colours", "Caret and selection"],
  writing: ["Focus mode", "Toolbar and strip", "PDF", "Prose check"],
  shortcuts: [],
  goals: [],
  storage: ["Recently deleted", "Backups", "Google Drive"],
};

/** Ids of settings that are not rows of Settings: Document setup or Research draws them. */
export const MOVED_OUT: ReadonlySet<string> = new Set([
  "writing.scrollThroughSections", "research.citationStyle", "page.notes", "page.noteNumbering",
]);

/** A group is named by its tab and its name, so two tabs may use one name. */
export const groupKey = (def: SettingDef<unknown>): string => `${def.tab}:${def.group}`;

/** The drawn rows grouped by their group, in the order GROUPS gives for each tab. */
export function byGroup(defs: SettingDef<unknown>[]): [string, SettingDef<unknown>[]][] {
  const out = new Map<string, { name: string; defs: SettingDef<unknown>[] }>();
  for (const def of defs) {
    const key = groupKey(def);
    out.set(key, { name: def.group, defs: [...(out.get(key)?.defs ?? []), def] });
  }
  const rank = (def: SettingDef<unknown>) => {
    const at = GROUPS[def.tab].indexOf(def.group);
    return at < 0 ? GROUPS[def.tab].length : at;
  };
  return [...out.values()]
    .sort((a, b) => rank(a.defs[0]) - rank(b.defs[0]))
    .map(({ name, defs: list }) => [name, list]);
}
