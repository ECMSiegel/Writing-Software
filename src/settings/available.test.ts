import { afterEach, describe, expect, it, vi } from "vitest";
import "./registry";
import { rankSettings } from "./search";
import { drawsRow } from "./SettingRow";
import { allSettings, defineSetting } from "./store";

// `drawsRow` is one part of the `isRow` filter (SettingsPage.tsx) that Settings draws its tabs and searches its rows with.
const rows = () => allSettings().filter(drawsRow);
const ids = () => rows().map((def) => def.id);
const found = (needle: string) => {
  const { answers, mentioned } = rankSettings(rows(), [], needle);
  return [...answers, ...mentioned].flatMap((r) => ("def" in r ? [r.def.id] : []));
};

afterEach(() => vi.unstubAllEnvs());

const NOT_ON_THE_WEB = ["appIcon", "trash.days", "backup.folder", "backup.keep", "export.pdfEngine"];

describe("SettingDef.available", () => {
  it("removes a row from the list and from search, whatever its control", () => {
    let there = true;
    defineSetting<boolean>({
      id: "test.available", reach: "app", default: false, parse: () => undefined, label: "Zebra crossing",
      tab: "general", group: "Test", control: { kind: "toggle" }, available: () => there,
    });
    expect([ids().includes("test.available"), found("zebra")]).toEqual([true, ["test.available"]]);
    there = false;
    expect([ids().includes("test.available"), found("zebra")]).toEqual([false, []]);
  });

  it("takes the Mac's rows off the web version and gives it one Restore row", () => {
    expect(NOT_ON_THE_WEB.filter((id) => !ids().includes(id))).toEqual([]);
    expect(ids()).not.toContain("backup.restore");
    expect(found("dock")).toContain("appIcon");
    vi.stubEnv("VITE_FOLIO_HOME", "web");
    expect(NOT_ON_THE_WEB.filter((id) => ids().includes(id))).toEqual([]);
    expect(ids()).toContain("backup.restore");
    expect(found("dock")).toEqual([]);
  });
});
