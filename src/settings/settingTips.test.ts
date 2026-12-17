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
  // RD-10 and SC-18: the "Section headings" rows and the scroll row sit in the "New in 0.7.0" table.
  for (const line of TIPS.slice(end).split("\n")) {
    const cells = line.slice(1, -1).split(" | ").map((c) => c.trim());
    if (line.startsWith("|") && (cells[1] === "read.sectionHeadings" || cells[1] === "export.sectionHeadings" || cells[1] === SCROLL_ID)) rows.set(cells[1], cells[3]);
  }
  return rows;
}

// SC-18: a build with VITE_SC_DISABLED=1 never registers "Scroll through sections", so its approved line has no def to be found on.
const SCROLL_ID = "writing.scrollThroughSections";
const WITHDRAWN = import.meta.env.VITE_SC_DISABLED === "1";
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
      if (id === SCROLL_ID && WITHDRAWN) {
        expect(defs.has(id), "withdrawn: no def").toBe(false);
        continue;
      }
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
      expect(lines.has(def.id), `${def.id} has an unapproved help`).toBe(true);
    }
    for (const [id, line] of [...lines, ["palette", PALETTE_HELP] as const]) {
      expect(line.length, id).toBeLessThanOrEqual(200);
      expect(sentences(line), id).toBeLessThanOrEqual(THREE_SENTENCES.has(id) ? 3 : 2);
    }
  });
  it("Scroll through sections: its approved line is required word for word, and withdrawn builds hold no def", () => {
    expect(lines.get(SCROLL_ID)).toMatch(/^Shows every manuscript section one after another in one scroll/);
    expect(defs.has(SCROLL_ID)).toBe(!WITHDRAWN);
    if (!WITHDRAWN) expect(defs.get(SCROLL_ID)!.help).toBe(lines.get(SCROLL_ID));
  });
  it("Goal scope, Goal day and the toolbar rows stay without one", () => {
    expect(defs.get("goals.main")?.help).toBeUndefined();
    expect(defs.get("caret.blink")?.help).toBeUndefined();
  });
});
