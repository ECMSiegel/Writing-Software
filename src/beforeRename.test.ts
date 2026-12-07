// FP40 step 1-2. Files saved by the app BEFORE the rename (kept in tests/fixtures/before-rename/) must still
// load after it. Run once with WRITE_BEFORE_RENAME=1 on an untouched tree to (re)create the fixtures.
import { beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import "./settings/registry";
import { useStorage } from "./settings/store";
import { exportSetup, loadSetup } from "./settings/setupFile";
import { exportLookFile, readLookFile } from "./looks/lookFile";
import { exportKeySet, importKeySet } from "./actions/keyset";
import { exportTemplateFile, readTemplateFile } from "./templates/templateFile";
import { exportMarkdownBundle, importMarkdownBundle } from "./export/markdownBundle";
import { createProjectArchive, readProjectArchive } from "./projectArchive";
import { makeLink, parseLink } from "./native/links";
import { newProject } from "./model";
import { setShortcutOverrides } from "./shortcuts/store";
import { defaultDocumentSettings } from "./research/types";
import type { WritingTemplate } from "./templates";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "tests", "fixtures", "before-rename");
const WRITE = process.env.WRITE_BEFORE_RENAME === "1";

function fakeStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (k: string) => data.get(k) ?? null,
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const LOOK = { id: "my-look", name: "My look", base: "auto" as const, tokens: { "--paper": "#fffaf0" }, darkTokens: { "--paper": "#111111" } };
const TEMPLATE: WritingTemplate = {
  id: "t1", name: "Thesis", description: "Chapters.", custom: true,
  settings: { ...defaultDocumentSettings },
  sections: [{ title: "Chapter 1", content: { type: "doc", content: [{ type: "paragraph" }] } }],
};
const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const SECTION_ID = "22222222-2222-4222-8222-222222222222";
const LINK = `personalword://open?project=${PROJECT_ID}&section=${SECTION_ID}`;

beforeEach(() => {
  useStorage(fakeStorage());
  setShortcutOverrides({});
});

describe.skipIf(!WRITE)("write the before-rename fixtures (untouched tree only)", () => {
  it("saves one file of each kind with the app's own code", async () => {
    mkdirSync(DIR, { recursive: true });
    setShortcutOverrides({ focusMode: { key: "g", meta: true, shift: true } });
    const project = newProject("Before rename");
    writeFileSync(join(DIR, "project.json"), await createProjectArchive(project, async () => { throw new Error("no assets"); }));
    writeFileSync(join(DIR, "setup.pwsetup"), exportSetup());
    writeFileSync(join(DIR, "look.pwlook"), exportLookFile(LOOK));
    writeFileSync(join(DIR, "keys.pwkeys"), exportKeySet());
    writeFileSync(join(DIR, "template.pwtemplate"), exportTemplateFile(TEMPLATE));
    const blob = await exportMarkdownBundle(project);
    writeFileSync(join(DIR, "bundle.zip"), new Uint8Array(await blob.arrayBuffer()));
    writeFileSync(join(DIR, "link.txt"), makeLink(PROJECT_ID, SECTION_ID) + "\n");
  });
});

describe("files saved before the rename still load", () => {
  const read = (name: string) => readFileSync(join(DIR, name));
  it("project archive", async () => {
    const r = await readProjectArchive(read("project.json").toString("utf8"));
    expect(r.project.title).toBe("Before rename");
  });
  it("setup file", () => {
    expect(loadSetup(read("setup.pwsetup").toString("utf8")).ok).toBe(true);
  });
  it("look file", () => {
    const r = readLookFile(read("look.pwlook").toString("utf8"));
    expect(r.ok).toBe(true);
  });
  it("key set", () => {
    expect(importKeySet(read("keys.pwkeys").toString("utf8"))).toEqual({ applied: 1, refused: [] });
  });
  it("template file", () => {
    const r = readTemplateFile(read("template.pwtemplate").toString("utf8"));
    expect(r.ok).toBe(true);
  });
  it("Markdown bundle", async () => {
    const draft = await importMarkdownBundle(new Uint8Array(read("bundle.zip")), "bundle.zip");
    expect(draft).toBeTruthy();
  });
  it("personalword:// link", () => {
    const link = read("link.txt").toString("utf8").trim();
    expect(link).toBe(LINK);
    expect(parseLink(link)).toEqual({ projectId: PROJECT_ID, sectionId: SECTION_ID });
  });
});
