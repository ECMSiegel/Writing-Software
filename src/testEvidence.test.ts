import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

// Browser specs must write their pictures through testInfo.outputPath(...), never into docs/.
// Only the two README generators may write into docs/evidence. Comment lines are skipped:
// they name the plan a test belongs to and write nothing.
const TESTS_DIR = path.resolve(__dirname, "..", "tests");
const EVIDENCE_WRITERS = new Set(["readme-shots.spec.ts", "readme-gallery.spec.ts"]);

function isComment(trimmed: string): boolean {
  return trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*");
}

describe("browser specs do not write into docs/", () => {
  it("no tests/*.ts file writes to docs/agent-work or to docs/evidence (except the README generators)", () => {
    const offenders: string[] = [];
    for (const name of fs.readdirSync(TESTS_DIR).filter((f) => f.endsWith(".ts")).sort()) {
      const lines = fs.readFileSync(path.join(TESTS_DIR, name), "utf-8").split("\n");
      const hits = lines.filter((line) => {
        const trimmed = line.trim();
        if (isComment(trimmed)) return false;
        if (trimmed.includes("docs/agent-work")) return true;
        return trimmed.includes("docs/evidence") && !EVIDENCE_WRITERS.has(name);
      });
      if (hits.length > 0) offenders.push(name);
    }
    expect(offenders).toEqual([]);
  });
});
