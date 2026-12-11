// FP40: the product is "Writing Software". Part (a): no file the app is built from still says "Personal Word".
// Part (b): every saved-data name (Decision 16) is still where it was, because moving one hides saved writing.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(join(ROOT, dir))) {
    const rel = join(dir, name);
    if (statSync(join(ROOT, rel)).isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}

const TEXT_FILE = /\.(ts|tsx|css|json|rs|py|txt|html|md|toml|yml|yaml)$/;
const isTest = (f: string) => /\.test\.tsx?$/.test(f);
const ALLOWED = new Set(["src/export/export-fixtures.ts"]); // fixture title stays: a stored snapshot depends on it

describe("the product name", () => {
  // .github too (board ruling "Final polish ruling: productName test scans .github"): release.yml once passed the old app name.
  it("(a) no source, Rust, resource, script, workflow or config file says Personal Word", () => {
    const files = [
      ...walk("src"), ...walk("src-tauri/src"), ...walk("src-tauri/resources"), ...walk("scripts"), ...walk(".github"),
      "index.html", "src-tauri/tauri.conf.json",
    ].filter((f) => TEXT_FILE.test(f) && !isTest(f) && !ALLOWED.has(f));
    const hits = files.flatMap((f) =>
      // Also the joined forms of the old repository address (case-sensitive, so the saved scheme "personalword" is not caught).
      read(f).split("\n").flatMap((line, i) => (/personal\s+word/i.test(line) || /Personal-Word|PersonalWord/.test(line) ? [`${relative(".", f)}:${i + 1}: ${line.trim().slice(0, 80)}`] : [])),
    );
    expect(hits).toEqual([]);
  });
});

// Each saved-data name, with the one file that holds it today. Decision 16 of docs/agent-work/2026-12-05-final-polish/PLAN.md.
const NEVER_CHANGE: [string, string][] = [
  ["com.folio.writing", "src-tauri/tauri.conf.json"],
  ["com.folio.smoke", "src-tauri/src/smoke.rs"],
  ["folio.workspace.interfaceFont", "src/settings/defs/general.ts"],
  ["personal-word.restoreTabs", "src/settings/defs/launch.ts"],
  ["personal-word.templates", "src/app/sessionState.ts"],
  ["folio:open-link", "src/native/links.ts"],
  ["folio:open-link", "src-tauri/src/lib.rs"],
  ['"personal-word"', "src/projectArchive.ts"],
  ["personal-word-setup", "src/settings/setupFile.ts"],
  ["personal-word-look", "src/looks/lookFile.ts"],
  ["personal-word-keys", "src/actions/keyset.ts"],
  ["personal-word-template", "src/templates/templateFile.ts"],
  ["personal-word-markdown-bundle", "src/export/markdownBundle.ts"],
  ["`personal-word-${list.kind}-${list.id}`", "src/export/docx/numbering.ts"],
  [".personal-word-backup.json", "src-tauri/src/backup.rs"],
  ["personal-word-instance.lock", "src-tauri/src/lib.rs"],
  ["personal-word-preview", "src-tauri/src/shell.rs"],
  [".pwsetup", "src/settings/SetupBlock.tsx"],
  [".pwlook", "src/settings/SetupBlock.tsx"],
  [".pwkeys", "src/settings/ShortcutsSettings.tsx"],
  [".pwtemplate", "src/settings/SetupBlock.tsx"],
  ["personalword://", "src/native/links.ts"],
  ['"personalword:"', "src/native/links.ts"],
  ['name = "folio"', "src-tauri/Cargo.toml"],
  ['name = "folio_lib"', "src-tauri/Cargo.toml"],
  ['"name": "personal-word"', "package.json"],
  ["Personal Word export fixture", "src/export/export-fixtures.ts"],
  ["<string>personalword</string>", "src-tauri/Info.plist"],
  ["personal-word:trash-changed", "src/components/ProjectLibrary.tsx"],
  ['"folio.preview."', "src/storage.ts"],
];

describe("names that never change (Decision 16)", () => {
  it.each(NEVER_CHANGE)("%s is still in %s", (name, file) => {
    expect(read(file)).toContain(name);
  });
});
