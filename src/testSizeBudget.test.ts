import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Test size ratchet (workflow audit of 1 January 2027; the same kind of check as src/fileSize.test.ts).
// src/testSizeBudget.json holds one budget for all the test code: how many test files there are and how
// many lines they hold, over the unit tests (src/**/*.test.*), the browser specs (tests/**/*.spec.*) and
// the web version's specs (tests-web/**/*.spec.*). More than the budget fails: take out tests that repeat
// each other, do not raise the budget. Less than the budget passes; the budget is then lowered to the
// measured count plus the allowance below. START holds the budget when the ratchet was created, so the
// budget can never be raised above where it started. Only the owner's word raises START (a version that
// is joined with many new tests is such a time), and the count before and after goes in that commit.

const ROOT = process.cwd();
const BUDGET_FILE = "src/testSizeBudget.json";
// The counts on 1 January 2027 were 180,102 lines in 984 files. The allowance above them, 148 lines and
// 2 files, lets a repair bring its own small test; it is not room for a new suite.
const START = { lines: 180250, files: 986 };
const AREAS: [folder: string, test: RegExp][] = [
  ["src", /\.test\.[cm]?[jt]sx?$/],
  ["tests", /\.spec\.[cm]?[jt]sx?$/],
  ["tests-web", /\.spec\.[cm]?[jt]sx?$/],
];

function lineCount(text: string): number {
  let n = 0;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) n++;
  return n;
}

function measure(): { lines: number; files: number } {
  let lines = 0;
  let files = 0;
  for (const [folder, test] of AREAS) {
    const dir = join(ROOT, folder);
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
      if (!test.test(name)) continue;
      files++;
      lines += lineCount(readFileSync(join(dir, name), "utf8"));
    }
  }
  return { lines, files };
}

describe("test size ratchet", () => {
  it("all the test code stays within its budget of lines and files", () => {
    const problems: string[] = [];
    const budget = JSON.parse(readFileSync(join(ROOT, BUDGET_FILE), "utf8")) as Record<string, unknown>;
    const now = measure();

    for (const key of Object.keys(budget)) {
      if (!(key in START)) problems.push(`${key}: ${BUDGET_FILE} knows only "lines" and "files"`);
    }
    for (const key of ["lines", "files"] as const) {
      const value = budget[key];
      if (!Number.isInteger(value) || (value as number) < 1) {
        problems.push(`${key}: budget ${JSON.stringify(value)} is not a positive integer`);
        continue;
      }
      const n = value as number;
      if (n > START[key]) {
        problems.push(`${key}: budget ${n} is above its start value ${START[key]} -- never raise a budget`);
      }
      if (now[key] > n) {
        problems.push(
          `${key}: the tests hold ${now[key]}, budget ${n} (${now[key] - n} over) -- take out tests that repeat each other, do not raise the budget`,
        );
      }
    }
    // Nothing was counted: the folders were not found, and the check would pass for no reason.
    if (now.files === 0) problems.push("no test file was found under src, tests or tests-web");
    expect(problems).toEqual([]);
  });
});
