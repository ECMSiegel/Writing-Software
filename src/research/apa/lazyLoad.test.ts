import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

// A Chicago project must never load the APA engine (master Decision 4). This reads the source and fails when
// code outside src/research/apa/ reaches the engine, the worker, `citeproc` or the style data, or when anything
// but the worker pulls the engine in with a static import.

const root = join(__dirname, "..", "..");
const APA = "research/apa/";

/** Every module a file names: static imports and exports (with their type-only flag) and `import("...")` calls. */
function reaches(source: string): { path: string; kind: "static" | "type" | "dynamic" }[] {
  const found: { path: string; kind: "static" | "type" | "dynamic" }[] = [];
  const staticForm = /(?:^|[\n;])\s*(import|export)\s+(type\s+)?(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/g;
  for (const m of source.matchAll(staticForm)) found.push({ path: m[3], kind: m[2] ? "type" : "static" });
  for (const m of source.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)) found.push({ path: m[1], kind: "dynamic" });
  return found;
}

/** `files` maps a path under src/ (forward slashes) to its text. Returns one line per broken rule. */
function lazyLoadViolations(files: Record<string, string>): string[] {
  const problems: string[] = [];
  for (const [file, text] of Object.entries(files)) {
    const inside = file.startsWith(APA);
    const dir = file.slice(0, file.lastIndexOf("/") + 1);
    for (const { path, kind } of reaches(text)) {
      const target = path.startsWith(".") ? join(dir, path).split(sep).join("/") : path;
      const engine = /(^|\/)apaEngine(\.ts)?$/.test(target);
      const worker = /(^|\/)apaWorker(\.ts)?$/.test(target);
      const data = target.includes(`${APA}data/`) || /(^|\/)data\/(apa\.csl|locales)/.test(target);
      if (!inside && (target === "citeproc" || engine || worker || data))
        problems.push(`${file} reaches "${path}" from outside src/${APA}`);
      if (inside && kind === "static" && engine && file !== `${APA}apaWorker.ts`)
        problems.push(`${file} imports the engine with a static import ("${path}"); only apaWorker.ts may`);
      if (inside && kind !== "type" && worker)
        problems.push(`${file} imports the worker file ("${path}"); it is started with new Worker(new URL(...)) only`);
      if (inside && kind === "static" && target === "citeproc" && file !== `${APA}apaEngine.ts`)
        problems.push(`${file} imports citeproc; only apaEngine.ts may`);
    }
  }
  return problems;
}

function sourceFiles(dir: string, out: Record<string, string> = {}): Record<string, string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, out);
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts"))
      out[relative(root, full).split(sep).join("/")] = readFileSync(full, "utf8");
  }
  return out;
}

describe("the APA engine is loaded only for an APA project", () => {
  it("the real source obeys every rule", () => {
    const files = sourceFiles(root);
    expect(Object.keys(files)).toContain(`${APA}runner.ts`);
    expect(lazyLoadViolations(files)).toEqual([]);
  });

  it("the runner reaches the engine only through import()", () => {
    const text = sourceFiles(root)[`${APA}runner.ts`];
    const toEngine = reaches(text).filter((r) => /apaEngine/.test(r.path));
    expect(toEngine).toEqual([{ path: "./apaEngine", kind: "dynamic" }]);
  });

  it("the check itself catches each way of breaking the rule", () => {
    const runner = "import type { ApaInput } from \"./types\";\nexport const run = () => import(\"./apaEngine\");\n";
    expect(lazyLoadViolations({ [`${APA}runner.ts`]: runner })).toEqual([]);
    expect(lazyLoadViolations({ [`${APA}runner.ts`]: `import { formatApa } from "./apaEngine";\n${runner}` })).toHaveLength(1);
    expect(lazyLoadViolations({ [`${APA}runner.ts`]: `export { formatApa } from "./apaEngine";\n` })).toHaveLength(1);
    expect(lazyLoadViolations({ [`${APA}input.ts`]: `import type { formatApa } from "./apaEngine";\n` })).toEqual([]);
    expect(lazyLoadViolations({ [`${APA}apaWorker.ts`]: `import { formatApa } from "./apaEngine";\n` })).toEqual([]);
    expect(lazyLoadViolations({ [`${APA}mapper.ts`]: `import CSL from "citeproc";\n` })).toHaveLength(1);
    expect(lazyLoadViolations({ "App.tsx": `import CSL from "citeproc";\n` })).toHaveLength(1);
    expect(lazyLoadViolations({ "App.tsx": `import { formatApa } from "./research/apa/apaEngine";\n` })).toHaveLength(1);
    expect(lazyLoadViolations({ "app/useX.ts": `const load = () => import("../research/apa/apaEngine");\n` })).toHaveLength(1);
    expect(lazyLoadViolations({ "research/citationStyle.ts": `import { orderReferences } from "./apa/references";\n` })).toEqual([]);
    expect(lazyLoadViolations({ "research/citationStyle.ts": `import styleXml from "./apa/data/apa.csl?raw";\n` })).toHaveLength(1);
    expect(lazyLoadViolations({ "research/other.ts": `import "./apa/apaWorker";\n` })).toHaveLength(1);
  });
});
