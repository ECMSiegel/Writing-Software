import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allSettings } from "./store";
import "./registry";
import { PALETTE_HELP } from "./GeneralSettings";

// ST-2: every explanation is the owner-approved line of SETTING-TIPS.md, word for word.
const TIPS = readFileSync("docs/agent-work/2026-12-13-0.7.0/SETTING-TIPS.md", "utf8");

/** The rows under "With an explanation" (before the "New in 0.7.0" table): id -> approved line. */
function approved(): Map<string, string> {
  const start = TIPS.indexOf("## With an explanation");
  const end = TIPS.indexOf("### New in 0.7.0");
  const rows = new Map<string, string>();
  for (const line of TIPS.slice(start, end).split("\n")) {
    if (!line.startsWith("|") || line.startsWith("|---") || line.includes("| Explanation |")) continue;
    const cells = line.slice(1, -1).split(" | ").map((c) => c.trim());
    expect(rows.has(cells[1]), `duplicate id ${cells[1]}`).toBe(false);
    rows.set(cells[1], cells[3]);
  }
  // The draft's own note to the owner is not part of the line.
  rows.set("currentLine", rows.get("currentLine")!.replace(/ \(With .*$/, ""));
  // RD-10: the two "Section headings" rows sit in the "New in 0.7.0" table; the scroll row there waits for SC-18.
  for (const line of TIPS.slice(end).split("\n")) {
    const cells = line.slice(1, -1).split(" | ").map((c) => c.trim());
    if (line.startsWith("|") && (cells[1] === "read.sectionHeadings" || cells[1] === "export.sectionHeadings")) rows.set(cells[1], cells[3]);
  }
  return rows;
}

// Owned by a later card (SC-18); not required yet. RD-10 moved the two "Section headings" rows into required coverage.
const LATER = new Set(["writing.scrollThroughSections"]);
// The owner approved these two lines at three sentences; the wording outranks the count (coordinator ruling, Q066).
const THREE_SENTENCES = new Set(["page.numberStyle", "pageLayout.lineLength"]);
const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).length;

describe("setting explanations", () => {
  const lines = approved();
  const defs = new Map(allSettings().map((d) => [d.id, d]));

  it("Status is APPROVED", () => {
    expect(TIPS).toMatch(/^Status: APPROVED/m);
  });
  it("each def-drawn row carries its approved line word for word", () => {
    for (const [id, line] of lines) {
      if (id.startsWith("appearance.main")) continue;
      expect(defs.has(id), `unknown id ${id}`).toBe(true);
      expect(defs.get(id)!.help, id).toBe(line);
    }
  });
  it("Palette's line is the approved one", () => {
    expect(PALETTE_HELP).toBe(lines.get("appearance.main (palette)"));
  });
  it("no def has a line that is not approved, and none is over two sentences or 200 characters", () => {
    for (const def of allSettings()) {
      if (def.help === undefined) continue;
      if (LATER.has(def.id)) continue;
      expect(lines.has(def.id), `${def.id} has an unapproved help`).toBe(true);
    }
    for (const [id, line] of [...lines, ["palette", PALETTE_HELP] as const]) {
      expect(line.length, id).toBeLessThanOrEqual(200);
      expect(sentences(line), id).toBeLessThanOrEqual(THREE_SENTENCES.has(id) ? 3 : 2);
    }
  });
  it("Goal scope, Goal day and the toolbar rows stay without one", () => {
    expect(defs.get("goals.main")?.help).toBeUndefined();
    expect(defs.get("caret.blink")?.help).toBeUndefined();
  });
});
