import { describe, expect, it } from "vitest";
import { LIVE_CAP, liveSections, windowOverflow } from "./sectionWindow";

function uniformSlots(count: number, height: number) {
  const ids = Array.from({ length: count }, (_, i) => `s${i}`);
  const tops = Array.from({ length: count }, (_, i) => i * height);
  const heights = Array.from({ length: count }, () => height);
  return { ids, tops, heights };
}

describe("SC-3: sectionWindow", () => {
  it("exports LIVE_CAP = 24 and covers top, middle, bottom, and distant caret in document order", () => {
    expect(LIVE_CAP).toBe(24);
    const base = uniformSlots(60, 400);

    // Top with distant caret at s55.
    const top = liveSections({ ...base, viewTop: 0, viewHeight: 900, caretId: "s55" });
    expect(top).toHaveLength(LIVE_CAP);
    expect(top).toContain("s0");
    expect(top).toContain("s1");
    expect(top).toContain("s2");
    expect(top).toContain("s55");
    // Document order preserved.
    const topIdx = top.map((id) => base.ids.indexOf(id));
    expect(topIdx).toEqual([...topIdx].sort((a, b) => a - b));

    // Middle around s30: s30..s32 visible, then overscan nearest first. s29 touches the
    // view (0), then s33 (300), s28 (400), s34 (700) ... so the window is exactly s19..s42.
    // Overscan taken in index order instead would give s0..s20 plus s30..s32.
    const mid = liveSections({ ...base, viewTop: 30 * 400, viewHeight: 900, caretId: "s30" });
    expect(mid).toEqual(Array.from({ length: 24 }, (_, i) => `s${19 + i}`));

    // Bottom.
    const bot = liveSections({ ...base, viewTop: 58 * 400, viewHeight: 900, caretId: "s59" });
    expect(bot).toHaveLength(LIVE_CAP);
    expect(bot).toContain("s58");
    expect(bot).toContain("s59");
  });

  it("takes overscan nearest first, an above/below tie going to the earlier section", () => {
    const base = uniformSlots(60, 400);
    // View [12000, 12800): s30 and s31 visible. s29 and s32 both touch the view (0),
    // s28 and s33 are both 400 away. Cap 5 leaves room for three: s29, s32, then the
    // tie at 400 goes to s28 (document order), not s33.
    const live = liveSections({ ...base, viewTop: 12000, viewHeight: 800, caretId: "s30", cap: 5 });
    expect(live).toEqual(["s28", "s29", "s30", "s31", "s32"]);
  });

  it("reserves 4 distant protected + 20 visible + nearby extras up to cap", () => {
    const base = uniformSlots(50, 100);
    // View [2000, 4000) -> s20..s39 are visible (20 sections).
    // 4 distant protected: caretId = s0, keep = { s1, s2, s49 }.
    const keep = new Set(["s1", "s2", "s49"]);
    const input = { ...base, viewTop: 2000, viewHeight: 2000, caretId: "s0", keep };
    const live = liveSections(input);
    expect(live).toHaveLength(24);
    for (const id of ["s0", "s1", "s2", "s49"]) expect(live).toContain(id);
    for (let i = 20; i < 40; i++) expect(live).toContain(`s${i}`);
    expect(windowOverflow(input).overflow).toBe(false);
  });

  it("reports overflow when 21 visible + 4 distant protected exceed cap 24, never exceeding cap", () => {
    const base = uniformSlots(50, 100);
    // View [2000, 4100) -> s20..s40 visible (21 sections).
    // 4 distant protected: caretId = s0, keep = { s1, s2, s49 }.
    const keep = new Set(["s1", "s2", "s49"]);
    const input = { ...base, viewTop: 2000, viewHeight: 2100, caretId: "s0", keep };
    const ov = windowOverflow(input);
    expect(ov.overflow).toBe(true);
    expect(ov.unionCount).toBe(25);
    expect(ov.cap).toBe(24);

    const live = liveSections(input);
    expect(live).toHaveLength(24);
    // All 4 protected must be kept.
    for (const id of ["s0", "s1", "s2", "s49"]) expect(live).toContain(id);
  });

  it("caps 300 tiny visible slots at 24 and reports overflow", () => {
    const base = uniformSlots(300, 2);
    const input = { ...base, viewTop: 0, viewHeight: 900, caretId: "s150" };
    const ov = windowOverflow(input);
    expect(ov.overflow).toBe(true);
    expect(ov.visibleCount).toBe(300);
    const live = liveSections(input);
    expect(live).toHaveLength(24);
    expect(live).toContain("s150");
  });

  it("works with tall sections and cap 3", () => {
    const base = uniformSlots(10, 1200);
    const live = liveSections({ ...base, viewTop: 2400, viewHeight: 900, caretId: "s2", cap: 3 });
    expect(live).toHaveLength(3);
    expect(live).toContain("s2");
    expect(windowOverflow({ ...base, viewTop: 2400, viewHeight: 900, caretId: "s2", cap: 3 }).overflow).toBe(false);
  });
});
