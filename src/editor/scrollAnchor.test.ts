import { describe, expect, it } from "vitest";
import { anchorCorrection, pickAnchor, type AnchorSlot, type ScrollAnchor } from "./scrollAnchor";

describe("SC-2: scrollAnchor", () => {
  const slots: AnchorSlot[] = [
    { id: "s0", top: 0, bottom: 200 },
    { id: "s1", top: 200, bottom: 500 },
    { id: "s2", top: 500, bottom: 900 },
    { id: "s3", top: 900, bottom: 1300 },
  ];

  it("picks the first slot whose bottom is below viewTop", () => {
    const a1 = pickAnchor(slots, 250);
    expect(a1).toEqual({ id: "s1", offset: -50, vanished: false });

    const a2 = pickAnchor(slots, 500);
    expect(a2).toEqual({ id: "s2", offset: 0, vanished: false });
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

  it("gives the right correction for the same anchor at two different viewTop values", () => {
    const anchor: ScrollAnchor = { id: "s2", offset: -50 };
    // At viewTop = 550, s2 moved to 620 -> +120.
    expect(anchorCorrection(anchor, 620, 550)).toBe(120);
    // If user scrolled further to viewTop = 610 before correction ran, s2 at 620 -> +60.
    expect(anchorCorrection(anchor, 620, 610)).toBe(60);
  });

  it("reports a vanished anchor and falls back to next, else previous, else first from previousOrder", () => {
    const oldOrder = ["s0", "s1", "s2", "s3"];

    // Vanished s1 -> picks next (s2).
    const withoutS1 = slots.filter((s) => s.id !== "s1");
    const nextFallback = pickAnchor(withoutS1, 250, oldOrder, "s1");
    expect(nextFallback).toEqual({ id: "s2", offset: 250, vanished: true });

    // Vanished last (s3) -> picks previous (s2).
    const withoutS3 = slots.filter((s) => s.id !== "s3");
    const prevFallback = pickAnchor(withoutS3, 950, oldOrder, "s3");
    expect(prevFallback).toEqual({ id: "s2", offset: -450, vanished: true });

    // Vanished s0 and s1 (when looking for s0, s1 is gone too) -> picks next surviving (s2),
    // and if only s3 survives, picks first surviving (s3).
    const onlyS3 = [slots[3]];
    const firstFallback = pickAnchor(onlyS3, 50, oldOrder, "s0");
    expect(firstFallback).toEqual({ id: "s3", offset: 850, vanished: true });
  });
});
