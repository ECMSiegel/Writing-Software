import { defaultDocumentSettings, type DocumentSettings } from "./types";

/**
 * A project may store only some document settings (the ones the owner changed).
 * The editor and the exports fill the rest in the same way, so the page shows what prints.
 */
export type StoredDocumentSettings = Partial<DocumentSettings>;

/** What the editor shows for any setting a project has not stored. */
export const editorSettings = (stored?: StoredDocumentSettings): DocumentSettings => ({
  ...defaultDocumentSettings,
  ...stored,
});

/** What the PDF/Word export and the Export panel use for unstored settings. */
export const exportSettings = editorSettings;

/** Whether section titles are included in exports; absent means on. */
export const sectionHeadingsOn = (settings?: Partial<DocumentSettings>): boolean =>
  settings?.sectionHeadings !== false;

/** Only the keys of `next` whose value differs from `before`. */
export function changedSettings(
  before: DocumentSettings,
  next: DocumentSettings,
): StoredDocumentSettings {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(next) as (keyof DocumentSettings)[]) {
    if (next[key] !== before[key]) out[key] = next[key];
  }
  return out as StoredDocumentSettings;
}
