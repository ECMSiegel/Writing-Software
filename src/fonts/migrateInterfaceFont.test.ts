import { describe, expect, it } from "vitest";
import { migrateInterfaceFont } from "./migrateInterfaceFont";
import { BUILT_IN_FONTS, DEFAULT_FONT } from "./registry";

const KEY = "folio.workspace.interfaceFont";
const MARKER = "personal-word.migrated.systemFont";
const FUTURA = BUILT_IN_FONTS[0]!.stack;

function memory(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    storage: {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
    } as Storage,
  };
}

describe("migrateInterfaceFont", () => {
  it("no key and no marker: only the marker is written", () => {
    const { map, storage } = memory();
    migrateInterfaceFont(storage);
    expect([...map.entries()]).toEqual([[MARKER, "1"]]);
  });
  it("built-in Futura and no marker becomes System", () => {
    const { map, storage } = memory({ [KEY]: FUTURA });
    migrateInterfaceFont(storage);
    expect(map.get(KEY)).toBe(DEFAULT_FONT);
    expect(map.get(MARKER)).toBe("1");
  });
  it("a custom or other built-in font and no marker is unchanged", () => {
    for (const stack of ['"Menlo", sans-serif', BUILT_IN_FONTS[1]!.stack]) {
      const { map, storage } = memory({ [KEY]: stack });
      migrateInterfaceFont(storage);
      expect(map.get(KEY)).toBe(stack);
      expect(map.get(MARKER)).toBe("1");
    }
  });
  it("Futura chosen after the marker exists is unchanged on the next start", () => {
    const { map, storage } = memory({ [MARKER]: "1", [KEY]: FUTURA });
    migrateInterfaceFont(storage);
    expect(map.get(KEY)).toBe(FUTURA);
  });
});
