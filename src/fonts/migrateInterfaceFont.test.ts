import { describe, expect, it } from "vitest";
import { memoryStorage } from "../test/memoryStorage";
import { migrateInterfaceFont } from "./migrateInterfaceFont";
import { BUILT_IN_FONTS, DEFAULT_FONT } from "./registry";

const KEY = "folio.workspace.interfaceFont";
const MARKER = "personal-word.migrated.systemFont";
const FUTURA = BUILT_IN_FONTS[0]!.stack;

describe("migrateInterfaceFont", () => {
  it("no key and no marker: only the marker is written", () => {
    const storage = memoryStorage();
    migrateInterfaceFont(storage);
    expect(Object.entries(storage)).toEqual([[MARKER, "1"]]);
  });
  it("built-in Futura and no marker becomes System", () => {
    const storage = memoryStorage({ [KEY]: FUTURA });
    migrateInterfaceFont(storage);
    expect(storage.getItem(KEY)).toBe(DEFAULT_FONT);
    expect(storage.getItem(MARKER)).toBe("1");
  });
  it("a custom or other built-in font and no marker is unchanged", () => {
    for (const stack of ['"Menlo", sans-serif', BUILT_IN_FONTS[1]!.stack]) {
      const storage = memoryStorage({ [KEY]: stack });
      migrateInterfaceFont(storage);
      expect(storage.getItem(KEY)).toBe(stack);
      expect(storage.getItem(MARKER)).toBe("1");
    }
  });
  it("Futura chosen after the marker exists is unchanged on the next start", () => {
    const storage = memoryStorage({ [MARKER]: "1", [KEY]: FUTURA });
    migrateInterfaceFont(storage);
    expect(storage.getItem(KEY)).toBe(FUTURA);
  });
});
