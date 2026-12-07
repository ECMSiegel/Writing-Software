import { BUILT_IN_FONTS, DEFAULT_FONT } from "./registry";

const KEY = "folio.workspace.interfaceFont";
const MARKER = "personal-word.migrated.systemFont";

/**
 * Once, before the app draws: an interface font still set to the old built-in default (Futura) becomes
 * the System font. Any other choice stays; after the marker exists a chosen Futura is never touched.
 */
export function migrateInterfaceFont(storage: Storage = localStorage): void {
  if (storage.getItem(MARKER) !== null) return;
  storage.setItem(MARKER, "1");
  if (storage.getItem(KEY) === BUILT_IN_FONTS[0]!.stack) storage.setItem(KEY, DEFAULT_FONT);
}
