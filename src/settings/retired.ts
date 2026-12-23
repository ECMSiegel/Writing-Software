/**
 * Ids that no longer do anything. A setup file or key set that still names one loads quietly: the value is
 * checked against the list below and then dropped, and nothing stored is touched. A live id always wins:
 * an entry here is used only when no live setting or action has that id (see setupFile.ts and shortcuts/store.ts).
 */

/** Each setting's check: the value it could have had. A value that fails it refuses the whole setup file. */
export const retiredSettings: Record<string, (value: unknown) => boolean> = {
  "reader.main": (value) => !!value && typeof value === "object",
  "read.sectionHeadings": (value) => typeof value === "boolean",
  "export.sectionHeadings": (value) => typeof value === "boolean",
  "page.screenTypeface": (value) => typeof value === "string" && value.trim() !== "",
  "typing.smart": (value) => typeof value === "boolean",
  "toolbar.mode": (value) => value === "bar" || value === "selection",
};

/** Actions that were removed; a saved key on one is dropped, not refused. */
export const retiredActions: ReadonlySet<string> = new Set(["go:read", "go:comments"]);

/** The retired check for an id, or undefined. Own keys only, so a name such as `constructor` is never a match. */
export function retiredSetting(id: string): ((value: unknown) => boolean) | undefined {
  return Object.hasOwn(retiredSettings, id) ? retiredSettings[id] : undefined;
}
