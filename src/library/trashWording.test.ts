import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Decision 7: every string a person can read calls the app's list "Recently deleted". Only "the Mac's Trash"
// (the real one) keeps the word. Ids, events and class names are identifiers, not strings a person reads.
const files = [
  "src/library/Trash.tsx",
  "src/App.tsx",
  "src/actions/defs/trash.ts",
  "src/actions/defs/projectSelection.ts",
  "src/components/ProjectLibrary.tsx",
  "src/settings/defs/trash.ts",
  "src/app/overlays/TrashSweep.tsx",
  "src/native/trash.ts",
  "src/storeHomes/previewHome.ts",
  "src/actions/trashOrder.ts",
  "src/app/projectTrash.ts",
];

function visibleTrashWords(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const found: string[] = [];
  for (const m of code.matchAll(/(["'`])((?:(?!\1)[^\\\n]|\\.)*)\1/g)) {
    const text = m[2];
    if (!/Trash/.test(text) || /^[\w./:-]+$/.test(text)) continue;
    if (!text.replace(/Mac's Trash/g, "").includes("Trash")) continue;
    found.push(text);
  }
  for (const line of code.split("\n")) if (/^\s*Trash\b/.test(line)) found.push(line.trim());
  return found.filter((t) => !/^[\w.:-]+$/.test(t));
}

describe("Recently deleted wording", () => {
  for (const file of files) {
    it(`${file} shows no bare "Trash" to a person`, () => {
      expect(visibleTrashWords(readFileSync(file, "utf8"))).toEqual([]);
    });
  }
  it("the detector sees a bare Trash string", () => {
    expect(visibleTrashWords('const a = "Moved to Trash";')).toEqual(["Moved to Trash"]);
    expect(visibleTrashWords('const a = "the Mac\'s Trash is full";')).toEqual([]);
    expect(visibleTrashWords('const a = "projects.showTrash";')).toEqual([]);
  });
});
