// AP-0: nothing outside src/layoutTraits.ts compares a project's templateId with a literal.
// Page layout facts (title page, page numbering, bibliography list) are read from layoutTraits / projectLayout instead.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = join(dirname(fileURLToPath(import.meta.url)));
const SELF = "templateIdLiterals.test.ts";

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

// Not page-layout facts, so allowed (AP-0, Decision 9): a type check, and "is this the Blank template" in new-project defaults.
// Only in that one file, and only the exempted text is removed: the rest of the line is still checked.
const ALLOWED: Record<string, string[]> = {
  "settings/defs/defaults.ts": ['typeof r.templateId !== "string"', 'project.templateId !== "blank"'],
};

const LITERAL_AFTER = /templateId\s*[!=]==?\s*["'`]/;
const LITERAL_BEFORE = /["'`][^"'`]*["'`]\s*[!=]==?\s*[\w.?!]*templateId\b/;

describe("templateId literals", () => {
  it("no source file compares templateId with a literal", () => {
    const hits: string[] = [];
    for (const full of walk(SRC)) {
      const rel = relative(SRC, full);
      if (!/\.tsx?$/.test(rel) || /\.test\./.test(rel) || rel === "layoutTraits.ts" || rel === SELF) continue;
      readFileSync(full, "utf8")
        .split("\n")
        .forEach((line, i) => {
          const checked = (ALLOWED[rel] ?? []).reduce((text, allowed) => text.split(allowed).join(""), line);
          if (LITERAL_AFTER.test(checked) || LITERAL_BEFORE.test(checked)) hits.push(`src/${rel}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(hits).toEqual([]);
  });
});
