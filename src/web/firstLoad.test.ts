import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";

// A first visit to the browser version waits for every file named by a plain import on the way from the page's own two
// (web/lateParts.ts). This reads the source and says by which way a package that is not needed there gets in.

const LATE = new Set(["jszip", "markdown-it", "pdf-lib", "docx", "citeproc", "pdfjs-dist"]);
const START = ["../main.tsx", "WriterGate.tsx"];

const fileOf = (path: string) =>
  [path, `${path}.ts`, `${path}.tsx`, join(path, "index.ts"), join(path, "index.tsx")].find((p) => /\.tsx?$/.test(p) && existsSync(p));

/** The modules a file names in imports and exports that stay in the built code. */
function named(source: string): string[] {
  const out: string[] = [];
  for (const [, , names, path] of source.matchAll(/^(import|export)\s+(?!type\s)(?:([^"';]*?)\s*from\s+)?"([^"]+)"/gm)) {
    const listed = /^\{([^}]*)\}$/.exec(names?.trim() ?? "")?.[1].split(",").map((n) => n.trim()).filter(Boolean);
    if (!listed?.length || listed.some((n) => !n.startsWith("type "))) out.push(path);
  }
  return out;
}

it("the first screen waits for no code that only an export, an import or a PDF needs", () => {
  const ways = new Map(START.map((name) => [join(__dirname, name), name]));
  const found: string[] = [];
  for (const [file, way] of ways) {
    for (const path of named(readFileSync(file, "utf8"))) {
      if (LATE.has(path.split("/")[0])) found.push(`${way} > ${path}`);
      const next = path.startsWith(".") && fileOf(join(dirname(file), path));
      if (next && !ways.has(next)) ways.set(next, `${way} > ${path}`);
    }
  }
  expect(ways.size).toBeGreaterThan(200);
  expect(found).toEqual([]);
});
