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
