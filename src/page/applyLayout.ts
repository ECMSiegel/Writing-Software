import type { PageLayout } from "../editor/formatting";
import type { Project } from "../model";
import { editorSettings } from "../research/documentSettingsDefaults";
import type { FourSides } from "./margins";

/**
 * The one change a new page layout makes to a project. `exported` are the same margins in inches, given
 * whenever `next.margins` changed. The screen and export margins are one set: a margin edit moves both in
 * the same change, so one undo step takes it back.
 */
export function applyLayoutChange(p: Project, next: PageLayout, exported?: FourSides): Project {
  const sameMargin =
    next.margin ===
    (p.pageLayout?.margin ?? editorSettings(p.documentSettings).marginInches * 96);
  const marginsEdited =
    !!next.margins &&
    JSON.stringify(next.margins) !== JSON.stringify(p.pageLayout?.margins);
  if (sameMargin && !marginsEdited) return { ...p, pageLayout: next };
  return {
    ...p,
    pageLayout: next,
    documentSettings: {
      ...p.documentSettings,
      marginInches: exported ? exported.top : next.margin / 96,
      ...(exported ? { margins: exported } : {}),
    },
  };
}

/** The keys of `next` whose value differs from `previous`. */
export function changedLayoutKeys(previous: PageLayout, next: PageLayout): string[] {
  return Object.keys(next).filter((key) =>
    JSON.stringify((next as unknown as Record<string, unknown>)[key]) !==
    JSON.stringify((previous as unknown as Record<string, unknown>)[key]),
  );
}

/** Page view and zoom are only how the page is shown, so a change of those alone is not undone. */
export const layoutUndoable = (keys: string[]): boolean =>
  keys.some((key) => key !== "mode" && key !== "zoom");
