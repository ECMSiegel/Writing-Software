import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({ on: false }));
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => native.on, invoke: vi.fn(async () => []) }));
vi.mock("../research/panel/useResearchPanel", () => ({
  useResearchPanel: () => ({ collapsed: {}, data: { sources: [] }, input: "", busy: false, status: "", zoteroTipId: "z" }),
}));

import { getAction } from "../actions/registry";
import { AddSource } from "../research/panel/AddSource";
import { BackupBlock } from "../settings/BackupBlock";
import { drawsRow } from "../settings/SettingRow";
import { appIcon } from "../settings/defs/appIcon";
import { backupFolder } from "../settings/defs/backup";
import { pdfEngineSetting } from "../settings/defs/pdfEngine";
import { trashDays } from "../settings/defs/trash";
import { setDesktopForTesting } from "../storage";
import { UpdateBlock } from "../updates/UpdateBlock";
import { capabilities } from "./capabilities";

type Name = keyof typeof capabilities;

/** Puts the app in one home: the Mac app, the browser preview, or the web build. */
function become(kind: "mac" | "preview" | "web") {
  native.on = kind === "mac";
  setDesktopForTesting(kind === "mac");
  vi.stubEnv("VITE_FOLIO_HOME", kind === "web" ? "web" : "");
}

afterEach(() => {
  native.on = false;
  setDesktopForTesting(false);
  vi.unstubAllEnvs();
});

const html = (part: ComponentType<any>, props = {}) => renderToStaticMarkup(createElement(part, props));
const ctx = {} as never;

// Read from the control itself, so a wrong answer cannot be typed twice.
const SHOWN: Record<Exclude<Name, "systemFontList" | "menuBar">, () => boolean> = {
  backupToFolder: () => drawsRow(backupFolder),
  restoreFromFolder: () => getAction("backup.restore")!.enabled!(ctx),
  revealInFinder: () => html(BackupBlock, { folder: "/B", setFolder: () => {} }).includes("Show in Finder"),
  checkForUpdates: () => html(UpdateBlock).includes("Check for updates"),
  pdfEngineChoice: () => drawsRow(pdfEngineSetting),
  zoteroRefresh: () => html(AddSource).includes("Connect local Zotero"),
  dockIcon: () => drawsRow(appIcon),
  copyLinks: () => getAction("project.copyLink")!.enabled!(ctx, { id: "p" }),
  macTrash: () => drawsRow(trashDays),
};

describe("capabilities", () => {
  // O15 adds "web" here once it hides what the web version cannot do.
  for (const kind of ["mac", "preview"] as const) {
    for (const [name, shown] of Object.entries(SHOWN)) {
      it(`${kind}: ${name} says whether its control is shown`, () => {
        become(kind);
        expect(capabilities[name as Name]()).toBe(shown());
      });
    }
  }

  it("answers for the two that have no control on the page", () => {
    become("mac");
    expect([capabilities.systemFontList(), capabilities.menuBar()]).toEqual([true, true]);
    become("preview");
    expect([capabilities.systemFontList(), capabilities.menuBar()]).toEqual([false, true]);
  });

  it("offers only restoring from a folder on the web, as planned", () => {
    become("web");
    expect((Object.keys(capabilities) as Name[]).filter((name) => capabilities[name]())).toEqual(["restoreFromFolder"]);
  });

  it("reads the home on every call, so a function kept from before a change gives the new answer", () => {
    const { restoreFromFolder } = capabilities;
    become("preview");
    expect(restoreFromFolder()).toBe(false);
    become("mac");
    expect(restoreFromFolder()).toBe(true);
  });
});
