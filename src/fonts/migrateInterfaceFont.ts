import { BUILT_IN_FONTS, DEFAULT_FONT } from "./registry";

const KEY = "folio.workspace.interfaceFont";
const MARKER = "personal-word.migrated.systemFont";

/**
 * Once, before the app draws: an interface font still set to the old built-in default (Futura) becomes
 * the System font. Any other choice stays; after the marker exists a chosen Futura is never touched.
 * A storage that takes no write must not stop the start: the font stays as it was.
 */
export function migrateInterfaceFont(storage: Storage = localStorage): void {
  try {
    if (storage.getItem(MARKER) !== null) return;
    storage.setItem(MARKER, "1");
    if (storage.getItem(KEY) === BUILT_IN_FONTS[0]!.stack) storage.setItem(KEY, DEFAULT_FONT);
  } catch {
    // no room, or storage refused
  }
}
