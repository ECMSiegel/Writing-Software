import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setDesktopForTesting } from "../storage";
import { invoke } from "@tauri-apps/api/core";
import { listTrash, restoreProject, seedPreviewTrash, setAsideProject, setAsidePreviewProject, sweepTrash, trashNow } from "../native/trash";
import { trashDays } from "../settings/defs/trash";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => undefined), isTauri: () => false }));

const id = "123e4567-e89b-42d3-a456-426614174000";

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => { values.delete(key); },
    setItem: (key, value) => { values.set(key, String(value)); },
  };
}

describe("Trash browser preview", () => {
  let store: Storage;
  beforeEach(() => {
    store = memoryStorage();
    vi.stubGlobal("localStorage", store);
    setDesktopForTesting(false);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setDesktopForTesting(false);
  });

  it("moves a project and its recovery records aside, then restores them", async () => {
    store.setItem(`folio.preview.project.${id}`, JSON.stringify({
      id, title: "Draft", entries: [{ id: "entry", kind: "section", text: "one two three" }],
    }));
    store.setItem(`folio.preview.history.${id}`, "history-copy");
    store.setItem(`folio.preview.snapshots.${id}`, "snapshot-copy");

    setAsidePreviewProject(id);

    expect(store.getItem(`folio.preview.project.${id}`)).toBeNull();
    expect(store.getItem(`folio.preview.trash.project.${id}`)).toContain("Draft");
    expect(store.getItem(`folio.preview.trash.history.${id}`)).toBe("history-copy");
    expect((await listTrash()).map(({ id: projectId, title, wordCount }) => ({ projectId, title, wordCount }))).toEqual([
      { projectId: id, title: "Draft", wordCount: 3 },
    ]);

    await restoreProject(id);
    expect(store.getItem(`folio.preview.project.${id}`)).toContain("Draft");
    expect(store.getItem(`folio.preview.history.${id}`)).toBe("history-copy");
    expect(store.getItem(`folio.preview.trash.project.${id}`)).toBeNull();
    expect(await listTrash()).toEqual([]);
  });

  it("never erases a set-aside project when preview cannot hand it to the Mac's Trash", async () => {
    store.setItem(`folio.preview.project.${id}`, JSON.stringify({
      id, title: "Draft", entries: [{ id: "entry", kind: "section", text: "kept" }],
    }));
    setAsidePreviewProject(id);

    await expect(trashNow(id)).rejects.toThrow(/only available in the Writing Software app/i);
    expect(store.getItem(`folio.preview.trash.project.${id}`)).toContain("Draft");
    expect(await sweepTrash(1)).toBe(0);
    expect(await listTrash()).toHaveLength(1);
  });

  it("uses 30 days by default and accepts only the four planned ages", () => {
    expect(trashDays.default).toBe(30);
    expect(trashDays.parse("0")).toBe(0);
    expect(trashDays.parse(7)).toBe(7);
    expect(trashDays.parse("30")).toBe(30);
    expect(trashDays.parse(90)).toBe(90);
    expect(trashDays.parse("14")).toBeUndefined();
  });

  it("lists copied preview rows and restores their copy on explicit removal", async () => {
    seedPreviewTrash([{ id, title: "Example", deletedAt: "2026-01-01T00:00:00.000Z", wordCount: 4 }]);
    expect(await listTrash()).toHaveLength(1);
    await restoreProject(id);
    expect(await listTrash()).toEqual([]);
  });
});

describe("Trash desktop set-aside", () => {
  afterEach(() => { setDesktopForTesting(false); vi.mocked(invoke).mockClear(); });
  it("writes the deletion date through trash_mark right after the project is set aside", async () => {
    setDesktopForTesting(true);
    await setAsideProject(id);
    const calls = vi.mocked(invoke).mock.calls.map(([name]) => name);
    expect(calls.at(-1)).toBe("trash_mark");
    expect(calls).toHaveLength(2);
    expect(vi.mocked(invoke).mock.calls.at(-1)?.[1]).toEqual({ id });
  });
});
