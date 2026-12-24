import { beforeEach, describe, expect, it } from "vitest";
import { newProject, type Project } from "../model";
import { bindProject, readSetting, useStorage, writeSetting } from "./store";
import {
  proseIgnore,
  proseLongSentence,
  proseProjectIgnore,
  proseRules,
} from "./defs/prose";

function memory(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  };
}

beforeEach(() => {
  useStorage(memory());
  bindProject(null, null);
});

describe("prose settings", () => {
  it("keeps the existing four rules on and adds optional rules off", () => {
    expect(readSetting(proseRules)).toEqual({
      repeat: true,
      passive: true,
      filler: true,
      long: true,
      adverbs: false,
      cliches: false,
      openers: false,
    });
  });

  it("stores the app threshold and ignored words through settings", () => {
    writeSetting(proseLongSentence, 55);
    writeSetting(proseIgnore, [
      "  Acme ",
      "",
      "a blessing in disguise",
      "Acme",
    ]);
    expect(readSetting(proseLongSentence)).toBe(55);
    expect(readSetting(proseIgnore)).toEqual([
      "Acme",
      "a blessing in disguise",
    ]);
  });

  it("stores the ignore list on the current project without changing other project settings", () => {
    let project: Project = {
      ...newProject("Prose settings"),
      settings: { "other.setting": true },
    };
    let mutate: (change: (project: Project) => Project) => null;
    mutate = (change) => {
      project = change(project);
      bindProject(project, mutate);
      return null;
    };
    bindProject(project, mutate);

    writeSetting(proseProjectIgnore, ["Place name"]);

    expect(readSetting(proseProjectIgnore)).toEqual(["Place name"]);
    expect(project.settings).toEqual({
      "other.setting": true,
      "prose.projectIgnore": ["Place name"],
    });
  });
});
