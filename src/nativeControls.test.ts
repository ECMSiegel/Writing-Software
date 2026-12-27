import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

// Native inputs (file, date, range, colour, select) are drawn in one folder, src/components/controls/.
const SRC = path.resolve(__dirname);
const HOME = path.join("src", "components", "controls") + path.sep;
// A match directly after "[" is a CSS selector, not an element.
const NATIVE = /(?<!\[)\btype\s*[=:]\s*\{?\s*["'](file|date|range|color)["']|<select\b|createElement\(\s*["']select["']/;

describe("native inputs live in src/components/controls", () => {
  it("no other non-test file draws a file, date, range, colour or select input", () => {
    const offenders: string[] = [];
    for (const file of fs.readdirSync(SRC, { recursive: true, encoding: "utf8" }).map((f) => path.join(SRC, f))) {
      if (!/\.(ts|tsx)$/.test(file) || /\.test\.(ts|tsx)$/.test(file)) continue;
      const rel = path.relative(path.resolve(SRC, ".."), file);
      if (rel.startsWith(HOME)) continue;
      fs.readFileSync(file, "utf-8").split("\n").forEach((line, i) => {
        if (NATIVE.test(line)) offenders.push(`${rel}:${i + 1}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});
