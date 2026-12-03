import { beforeEach, describe, expect, it } from "vitest";
import { launch } from "../settings/defs/launch";
import { jsonBool, readSetting, useStorage, writeSetting } from "../settings/store";
import { clampPosition, forgetResume, readResume, writeResume } from "./resume";

// A plain in-memory Storage, so these tests never touch the browser's own store.
function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    },
  } as Storage;
}

// The key an older build reads for "Restore open project tabs at launch".
const oldBuildReader = jsonBool("personal-word.restoreTabs");

describe("launch setting, stored under the old restoreTabs key", () => {
  let store: Storage;
  beforeEach(() => {
    store = memory();
    useStorage(store);
  });

  it("defaults to the Projects page when nothing is stored", () => {
    expect(readSetting(launch)).toBe("projects");
  });

  it("writes 'tabs' as true, which an older build still reads as restore tabs", () => {
    writeSetting(launch, "tabs");
    expect(store.getItem("personal-word.restoreTabs")).toBe("true");
    expect(oldBuildReader.read(store.getItem("personal-word.restoreTabs"))).toBe(true);
    expect(readSetting(launch)).toBe("tabs");
  });

  it("writes 'projects' as false, which an older build reads as no restore", () => {
    writeSetting(launch, "tabs");
    writeSetting(launch, "projects");
    expect(store.getItem("personal-word.restoreTabs")).toBe("false");
    expect(oldBuildReader.read(store.getItem("personal-word.restoreTabs"))).toBe(false);
    expect(readSetting(launch)).toBe("projects");
  });

  it("writes 'resume' as text an older build cannot read as a yes/no, so it falls back to its default", () => {
    writeSetting(launch, "resume");
    const raw = store.getItem("personal-word.restoreTabs");
    expect(raw).not.toBeNull();
    expect(oldBuildReader.read(raw)).toBeUndefined();
    expect(readSetting(launch)).toBe("resume");
  });

  it("reads a stored yes or no from an older build as tabs or projects", () => {
    store.setItem("personal-word.restoreTabs", "true");
    expect(readSetting(launch)).toBe("tabs");
    store.setItem("personal-word.restoreTabs", "false");
    expect(readSetting(launch)).toBe("projects");
  });

  it("falls back to the default for a value nobody writes", () => {
    store.setItem("personal-word.restoreTabs", "\"maybe\"");
    expect(readSetting(launch)).toBe("projects");
  });
});

describe("resume state (last project, section, caret, scroll)", () => {
  it("is nothing until something is written", () => {
    expect(readResume(memory())).toBeNull();
  });

  it("round-trips through storage", () => {
    const store = memory();
    writeResume({ projectId: "p1", sectionId: "s2", caret: 41, scrollTop: 310 }, store);
    expect(readResume(store)).toEqual({ projectId: "p1", sectionId: "s2", caret: 41, scrollTop: 310 });
  });

  it("ignores stored text that is not a resume record", () => {
    const store = memory();
    store.setItem("personal-word.resume", "{not json");
    expect(readResume(store)).toBeNull();
    store.setItem("personal-word.resume", JSON.stringify({ projectId: 7, sectionId: "s" }));
    expect(readResume(store)).toBeNull();
  });

  it("replaces missing or bad numbers with zero", () => {
    const store = memory();
    store.setItem("personal-word.resume", JSON.stringify({ projectId: "p", sectionId: "s", caret: "x" }));
    expect(readResume(store)).toEqual({ projectId: "p", sectionId: "s", caret: 0, scrollTop: 0 });
  });

  it("keeps a caret position inside the document", () => {
    expect(clampPosition(500, 120)).toBe(120);
    expect(clampPosition(-3, 120)).toBe(0);
    expect(clampPosition(12.7, 120)).toBe(12);
  });
});

describe("forgetting the place of a project that was trashed", () => {
  it("removes the saved place only when it names that project", () => {
    const store = memory();
    writeResume({ projectId: "p-trashed", sectionId: "s1", caret: 4, scrollTop: 10 }, store);
    forgetResume("p-other", store);
    expect(readResume(store)?.projectId).toBe("p-trashed");
    forgetResume("p-trashed", store);
    expect(readResume(store)).toBeNull();
  });
});
