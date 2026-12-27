import { describe, it, expect } from "vitest";
import type { Fixture } from "./load";

const files = import.meta.glob("./*.json", { eager: true, import: "default" }) as Record<string, Fixture[]>;
const entries = Object.values(files).flat();

/** Lists what is wrong with one fixture entry; an empty list means the shape is right. */
export function problems(entry: Fixture): string[] {
  const out: string[] = [];
  if (typeof entry.id !== "string" || !/^F\d\d$/.test(entry.id)) out.push("id");
  if (typeof entry.group !== "string" || !entry.group.trim()) out.push("group");
  if (!Array.isArray(entry.rules)) out.push("rules");
  if (!["HIGH", "MEDIUM", "LOW"].includes(entry.confidence)) out.push("confidence");
  if (typeof entry.from !== "string" || !entry.from.trim()) out.push("from");
  if (typeof entry.verified !== "boolean") out.push("verified");
  if (entry.verified === true && (typeof entry.confirmedBy !== "string" || !entry.confirmedBy.trim())) {
    out.push("confirmedBy");
  }
  const source = entry.source as Record<string, unknown> | undefined;
  if (!source || !source.id || !source.kind || !source.title) out.push("source");
  if (!Array.isArray(entry.cases) || entry.cases.length === 0) out.push("cases");
  for (const c of entry.cases ?? []) {
    if (typeof c.locator !== "string") out.push("cases.locator");
    for (const key of ["full", "short", "bibliography"] as const) {
      if (typeof c[key] !== "string" && c[key] !== null) out.push(`cases.${key}`);
    }
  }
  return out;
}

describe("Chicago fixtures shape", () => {
  it("every entry is well formed", () => {
    for (const entry of entries) {
      expect(problems(entry), `entry ${entry.id}`).toEqual([]);
    }
  });
});
