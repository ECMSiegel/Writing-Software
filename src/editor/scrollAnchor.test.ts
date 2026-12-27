import { describe, expect, it } from "vitest";
import { anchorCorrection, pickAnchor, type AnchorSlot } from "./scrollAnchor";

describe("SC-2: scrollAnchor", () => {
  const slots: AnchorSlot[] = [
    { id: "s0", top: 0, bottom: 200 },
    { id: "s1", top: 200, bottom: 500 },
    { id: "s2", top: 500, bottom: 900 },
    { id: "s3", top: 900, bottom: 1300 },
  ];

  it("picks the first slot whose bottom is below viewTop", () => {
    const a1 = pickAnchor(slots, 250);
    expect(a1).toEqual({ id: "s1", offset: -50 });

    const a2 = pickAnchor(slots, 500);
    expect(a2).toEqual({ id: "s2", offset: 0 });
  });

  it("returns exact delta for height change above the anchor and 0 for change below", () => {
    const viewTop = 550;
    const anchor = pickAnchor(slots, viewTop)!;
    expect(anchor.id).toBe("s2");
    expect(anchor.offset).toBe(-50); // 500 - 550

    // Height above s2 grows by 120 px -> s2.top moves from 500 to 620.
    expect(anchorCorrection(anchor, 620, viewTop)).toBe(120);

    // Height below s2 changes -> s2.top stays 500 -> correction is 0.
    expect(anchorCorrection(anchor, 500, viewTop)).toBe(0);
  });
});
