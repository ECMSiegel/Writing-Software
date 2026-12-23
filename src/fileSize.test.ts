import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// File size ratchet (0.6.0 plan, card W0-R, master Decision 10 "RATCHET").
// src/fileSizeBudget.json holds a line budget per big file. A file longer than its budget fails
// (move code out instead of raising the budget). A file shorter than its budget passes; the
// budget is then lowered to the measured count. START holds the sizes when the ratchet was
// created, so no budget can ever be raised above where it started.

const ROOT = process.cwd();
const BUDGET_FILE = "src/fileSizeBudget.json";
const START: Record<string, number> = {
  "src/App.tsx": 3717,
  "src/Writer.tsx": 1678,
  "src/components/ProjectSidebar.tsx": 741,
  "src/research/ResearchPanel.tsx": 148,
  "src/editor/FormatBar.tsx": 636,
};

function lineCount(text: string): number {
  let n = 0;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) n++;
  return n;
}

describe("file size ratchet", () => {
  it("every big file stays within its line budget", () => {
    const budgetPath = join(ROOT, BUDGET_FILE);
    const problems: string[] = [];
    const budget = JSON.parse(readFileSync(budgetPath, "utf8")) as Record<string, unknown>;

    for (const file of Object.keys(START)) {
      if (!(file in budget)) problems.push(`${file}: missing from ${BUDGET_FILE}`);
    }
    for (const [file, value] of Object.entries(budget)) {
      if (!Number.isInteger(value) || (value as number) < 1) {
        problems.push(`${file}: budget ${JSON.stringify(value)} is not a positive integer`);
        continue;
      }
      const n = value as number;
      if (file in START && n > START[file]) {
        problems.push(`${file}: budget ${n} is above its start value ${START[file]} -- never raise a budget`);
      }
      const path = join(ROOT, file);
      if (!existsSync(path)) {
        problems.push(`${file}: in ${BUDGET_FILE} but the file does not exist`);
        continue;
      }
      const lines = lineCount(readFileSync(path, "utf8"));
      if (lines > n) {
        problems.push(`${file}: ${lines} lines, budget ${n} -- move code out, do not raise the budget`);
      }
    }
    expect(problems).toEqual([]);
  });

  // Gate A (0.6.0, card W0-6a): src/App.tsx must stay under 3,492 lines (the owner's bar).
  it("src/App.tsx budget is under the owner's bar of 3,492 lines", () => {
    const budget = JSON.parse(readFileSync(join(ROOT, BUDGET_FILE), "utf8")) as Record<string, number>;
    expect(budget["src/App.tsx"]).toBeLessThanOrEqual(3491);
  });
});
