import { describe, expect, it } from "vitest";
import { addFolder, emptyLibrary, togglePin, type LibraryState } from "./folders";
import { LibraryStore, PLACE_DUPLICATE_EVENT, placeCopy, type PlaceDuplicateDetail } from "./libraryStore";
import { setValue } from "./properties";

/** Storage whose reads and writes finish a few turns later, as native calls do. */
function slowStorage(initial: unknown) {
  let file = JSON.stringify(initial);
  const turns = async (n = 3) => { for (let i = 0; i < n; i++) await Promise.resolve(); await new Promise((r) => setTimeout(r, 2)); };
  return {
    get file() { return JSON.parse(file); },
    async readLibrary() { await turns(); return JSON.parse(file); },
    async writeLibrary(state: LibraryState) { await turns(); file = JSON.stringify(state); },
  };
}

const base: LibraryState = {
  ...emptyLibrary,
  folders: [{ id: "F", name: "F", parent: null }],
  placement: { a: "F" },
  order: { "items:F": ["p:a"] },
  properties: [{ id: "c1", name: "N", kind: "text" }],
  values: { a: { c1: "v" } },
};

async function openPage(storage: ReturnType<typeof slowStorage>) {
  const page = new EventTarget();
  const store = new LibraryStore(storage, { onState: () => {}, onError: () => {} });
  await store.load();
  page.addEventListener(PLACE_DUPLICATE_EVENT, (e) => store.handlePlaceDuplicate((e as CustomEvent<PlaceDuplicateDetail>).detail));
  return { page, store };
}
const settle = () => new Promise((r) => setTimeout(r, 80));

describe("placing a duplicate beside the page's own writes", () => {
  it("a page edit still being written is kept", async () => {
    const storage = slowStorage(base);
    const { page, store } = await openPage(storage);
    store.update((s) => addFolder(s, "New", null).state); // write now in flight
    expect(await placeCopy(storage, "a", "a2", page)).toBe(true);
    await settle();
    const saved = storage.file;
    expect(saved.folders.map((f: { name: string }) => f.name)).toContain("New");
    expect(saved.placement.a2).toBe("F");
    expect(saved.values.a2).toEqual({ c1: "v" });
    expect(store.current).toEqual(saved);
  });

  it("a page edit right after the duplicate keeps the copy's folder and values", async () => {
    const storage = slowStorage(base);
    const { page, store } = await openPage(storage);
    const placing = placeCopy(storage, "a", "a2", page);
    store.update((s) => togglePin(s, "p:a"));
    store.update((s) => setValue(s, "a", "c1", "w"));
    await placing;
    await settle();
    const saved = storage.file;
    expect(saved.pins).toEqual(["p:a"]);
    expect(saved.placement.a2).toBe("F");
    expect(saved.values.a2).toEqual({ c1: "v" });
    expect(saved.values.a).toEqual({ c1: "w" });
    expect(store.current).toEqual(saved);
  });

  it("two duplicates back to back both land", async () => {
    const storage = slowStorage(base);
    const { page, store } = await openPage(storage);
    await Promise.all([placeCopy(storage, "a", "a2", page), placeCopy(storage, "a", "a3", page)]);
    await settle();
    const saved = storage.file;
    expect(saved.placement.a2).toBe("F");
    expect(saved.placement.a3).toBe("F");
    expect(saved.order["items:F"]).toEqual(["p:a", "p:a3", "p:a2"]);
    expect(store.current).toEqual(saved);
  });

  it("with no page open it reads and writes the file itself", async () => {
    const storage = slowStorage(base);
    expect(await placeCopy(storage, "a", "a2", new EventTarget())).toBe(true);
    expect(storage.file.placement.a2).toBe("F");
  });

  it("a page whose library could not be read answers 'not placed' and writes nothing", async () => {
    const storage = slowStorage({ version: 99 });
    const before = JSON.stringify(storage.file);
    const { page } = await openPage(storage);
    expect(await placeCopy(storage, "a", "a2", page)).toBe(false);
    await settle();
    expect(JSON.stringify(storage.file)).toBe(before);
  });

  it("only one of two pages places it", async () => {
    const storage = slowStorage(base);
    const one = await openPage(storage);
    const two = new LibraryStore(storage, { onState: () => {}, onError: () => {} });
    await two.load();
    one.page.addEventListener(PLACE_DUPLICATE_EVENT, (e) => two.handlePlaceDuplicate((e as CustomEvent<PlaceDuplicateDetail>).detail));
    await placeCopy(storage, "a", "a2", one.page);
    expect(one.store.current.placement.a2).toBe("F");
    expect(two.current.placement.a2).toBeUndefined();
  });
});
