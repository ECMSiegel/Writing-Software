import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// MN-5: interface text is British ("centre", "organisation", "analysing", "labelled"). The ids and saved
// values that carry the American spelling (alignCenter, "center", "organization", "top-center") stay.
const banned: [string, string[]][] = [
  ["src/actions/defs/formatMore.ts", ["Align center"]],
  ["src/research/SourceForm.tsx", ['label: "Organization"', "Add organization author", "organization or literal name"]],
  ["src/research/types.ts", ["Top center", "Bottom center"]],
  ["src/components/ProseIssues.tsx", ["Analyzing"]],
  ["src/organization/RevisionComparison.tsx", ["labeled"]],
];

describe("interface spelling", () => {
  for (const [file, words] of banned) {
    it(`${file} shows no American spelling`, () => {
      const text = readFileSync(file, "utf8");
      for (const word of words) expect(text, `${file} still holds "${word}"`).not.toContain(word);
    });
  }
});
