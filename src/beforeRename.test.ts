// FP40 step 1-2. Files saved by the app BEFORE the rename (kept in tests/fixtures/before-rename/) must still
// load after it.
import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import "./settings/registry";
import { useStorage } from "./settings/store";
import { loadSetup } from "./settings/setupFile";
import { readLookFile } from "./looks/lookFile";
import { importKeySet } from "./actions/keyset";
import { readTemplateFile } from "./templates/templateFile";
import { importMarkdownBundle } from "./export/markdownBundle";
import { readProjectArchive } from "./projectArchive";
import { parseLink } from "./native/links";
import { setShortcutOverrides } from "./shortcuts/store";
import { fakeStorage } from "./test/fakeStorage";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "tests", "fixtures", "before-rename");

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const SECTION_ID = "22222222-2222-4222-8222-222222222222";
const LINK = `personalword://open?project=${PROJECT_ID}&section=${SECTION_ID}`;

beforeEach(() => {
  useStorage(fakeStorage());
  setShortcutOverrides({});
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
    expect(draft.project.title).toBe("Before rename");
  });
  it("personalword:// link", () => {
    const link = read("link.txt").toString("utf8").trim();
    expect(link).toBe(LINK);
    expect(parseLink(link)).toEqual({ projectId: PROJECT_ID, sectionId: SECTION_ID });
  });
});
