import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { filesUnder } from "./test/cssRules";

const cssFiles = filesUnder(".css");

describe("checkbox rules", () => {
  it("give a checkbox no corners but the style's own, and never the native look", () => {
    const bad: string[] = [];
    for (const file of cssFiles) {
      const css = readFileSync(file, "utf8");
      for (const m of css.matchAll(/([^{}]*checkbox[^{}]*)\{([^}]*)\}/g)) {
        const body = m[2];
        if ([...body.matchAll(/border-radius:\s*([^;]+)/g)].some((r) => !/^(0(px)?|var\(--radius-check\))$/.test(r[1].trim())) || /appearance:\s*auto/.test(body) || /accent-color/.test(body)) {
          bad.push(`${file}: ${m[1].trim()}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
