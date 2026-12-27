// FP40: the product is "Writing Software". Every saved-data name (Decision 16) is still where it was, because moving one hides saved writing.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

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
  ["<string>personalword</string>", "src-tauri/Info.plist"],
  ["personal-word:trash-changed", "src/components/ProjectLibrary.tsx"],
  ['"folio.preview."', "src/storage.ts"],
];

describe("names that never change (Decision 16)", () => {
  it.each(NEVER_CHANGE)("%s is still in %s", (name, file) => {
    expect(read(file)).toContain(name);
  });
});
