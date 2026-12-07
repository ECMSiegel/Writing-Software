import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// Stylesheet layers guard (final-polish plan, FP10, Decision 2).
// src/layers.css holds the one layer statement and is the first import in src/main.tsx. Every other
// stylesheet under src/ is wrapped whole: layout.css in `primitives`, the rest in `components`.

const ROOT = process.cwd();

function cssFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir)).flatMap((name) => {
    const rel = `${dir}/${name}`;
    if (statSync(join(ROOT, rel)).isDirectory()) return cssFiles(rel);
    return rel.endsWith(".css") ? [rel] : [];
  });
}

const FILES = cssFiles("src");
const OTHERS = FILES.filter((f) => f !== "src/layers.css");

describe("stylesheet layers", () => {
  it("layers.css holds exactly the one layer statement", () => {
    const text = readFileSync(join(ROOT, "src/layers.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").trim();
    expect(text).toBe("@layer reset, tokens, primitives, components, screens;");
  });

  it("main.tsx imports layers.css first", () => {
    const first = readFileSync(join(ROOT, "src/main.tsx"), "utf8").split("\n").find((l) => l.startsWith("import "));
    expect(first).toMatch(/^import ["']\.\/layers\.css["'];?$/);
  });

  it("every other stylesheet is wrapped whole in its layer", () => {
    const bad: string[] = [];
    for (const f of OTHERS) {
      const layer = f === "src/components/layout.css" ? "primitives" : "components";
      const text = readFileSync(join(ROOT, f), "utf8").replace(/\s+$/, "");
      if (!text.startsWith(`@layer ${layer} {`) || !text.endsWith("\n}")) bad.push(`${f}: must start with "@layer ${layer} {" and end with "}" at column 0`);
    }
    expect(bad).toEqual([]);
  });

  it("no stylesheet has a second @layer statement", () => {
    const bad = OTHERS.filter((f) => (readFileSync(join(ROOT, f), "utf8").match(/@layer\b/g) ?? []).length !== 1);
    expect(bad).toEqual([]);
  });
});
