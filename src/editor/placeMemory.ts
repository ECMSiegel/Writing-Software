// Where the writer was in each section, kept in memory until the app quits (K11). Nothing is written to storage
// and nothing is forgotten when the project changes. `recordPlace` and `applyPlace` in restorePlace.ts fill and use it.
import type { JSONContent } from "@tiptap/react";

export type Place = {
  sel: { from: number; to: number };
  /** The selection as it was made: a picture, table cells, a text's far end first (ProseMirror's JSON). */
  made?: unknown;
  /** `y`: the middle of the line at `pos` below the scroller's top, as a fraction of the view's height (K11.4). */
  line: { pos: number; y: number };
  /** The section's text when the place was recorded: a place whose text has since changed no longer fits. */
  content: JSONContent;
  /** The view was at its top: it comes back as `scrollTop` 0, whatever `line` says. */
  atTop: boolean;
};

const places = new Map<string, Place>();
const key = (projectId: string, entryId: string) => JSON.stringify([projectId, entryId]);

export const placeMemory = {
  get: (projectId: string, entryId: string): Place | undefined => places.get(key(projectId, entryId)),
  set: (projectId: string, entryId: string, place: Place): void => {
    places.set(key(projectId, entryId), place);
  },
};

/** The stored place of a section; null only for a section never opened. */
export const capturePlace = (projectId: string, entryId: string): Place | null => placeMemory.get(projectId, entryId) ?? null;
