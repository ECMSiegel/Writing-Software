import { describe, expect, it } from "vitest";
import {
  activeOf,
  besideOutcome,
  canClose,
  closePane,
  focusPane,
  openBeside,
  prune,
  pdfHolderIds,
  readSplit,
  readSplitRatio,
  select,
  setDivider,
  shares,
  SPLIT_RATIO_KEY,
  splitKey,
  MIN_PANE_WIDTH,
  thirdPaneFits,
  wouldAddPane,
  writeSplit,
  writeSplitRatio,
  type PaneContent,
  type Split,
} from "./split";

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

const ids = ["a", "b", "c", "d"];
const sources = ["s1"];
const entry = (id: string) => ({ kind: "entry" as const, id });
const pdf = (sourceId: string) => ({ kind: "pdf" as const, sourceId });
const pair: Split = { panes: [entry("a"), entry("b")], focused: 1, ratios: [0.5] };
const trio: Split = { panes: [entry("a"), entry("b"), entry("c")], focused: 1, ratios: [0.3, 0.3] };

describe("split keys", () => {
  it("are per project for panes and global for the ratio", () => {
    expect(splitKey("p1")).toBe("personal-word.split.p1");
    expect(SPLIT_RATIO_KEY).toBe("personal-word.splitRatio");
  });
});

describe("openBeside", () => {
  it("opens an entry beside the active one and focuses the new pane", () => {
    expect(openBeside(null, "a", entry("b"))).toEqual(pair);
  });
  it("seeds the first divider with the ratio it is given", () => {
    expect(openBeside(null, "a", entry("b"), 0.6)?.ratios).toEqual([0.6]);
    expect(openBeside(null, "a", entry("b"), 0.9)?.ratios).toEqual([0.75]);
  });
  it("opens a pdf beside and keeps focus on the entry", () => {
    expect(openBeside(null, "a", pdf("s1"))).toEqual({
      panes: [entry("a"), pdf("s1")],
      focused: 0,
      ratios: [0.5],
    });
  });
  it("does nothing for the entry already open, or without an active entry", () => {
    expect(openBeside(null, "a", entry("a"))).toBeNull();
    expect(openBeside(null, "", entry("a"))).toBeNull();
  });
  it("adds a third pane on the right while two are open", () => {
    const three = openBeside(pair, "b", entry("c"))!;
    expect(three.panes).toEqual([entry("a"), entry("b"), entry("c")]);
    expect(three.focused).toBe(2);
    expect(three.ratios).toHaveLength(2);
    const [x, y, z] = shares(three);
    expect(x + y + z).toBeCloseTo(1, 9);
    expect(Math.min(x, y, z)).toBeGreaterThanOrEqual(0.2);
  });
  it("adds a pdf as the third pane without moving focus", () => {
    const three = openBeside(pair, "b", pdf("s1"))!;
    expect(three.panes).toEqual([entry("a"), entry("b"), pdf("s1")]);
    expect(three.focused).toBe(1);
  });
  it("replaces the pdf pane when another pdf is opened", () => {
    const withPdf: Split = { panes: [entry("a"), pdf("s1")], focused: 0, ratios: [0.5] };
    expect(openBeside(withPdf, "a", pdf("s2"))).toEqual({ ...withPdf, panes: [entry("a"), pdf("s2")] });
    expect(openBeside(withPdf, "a", pdf("s1"))).toBe(withPdf);
  });
  it("focuses the pane already showing the target (B4)", () => {
    expect(openBeside(pair, "b", entry("a"))).toEqual({ ...pair, focused: 0 });
    expect(openBeside(trio, "b", entry("c"))).toEqual({ ...trio, focused: 2 });
  });
  it("with three panes open, replaces the focused pane (pane last used)", () => {
    expect(openBeside(trio, "b", entry("d"))).toEqual({
      ...trio,
      panes: [entry("a"), entry("d"), entry("c")],
    });
    expect(openBeside({ ...trio, focused: 0 }, "a", entry("d"))?.panes).toEqual([entry("d"), entry("b"), entry("c")]);
  });
  it("with three panes open, a pdf replaces the last pane that is not focused", () => {
    expect(openBeside(trio, "b", pdf("s1"))?.panes).toEqual([entry("a"), entry("b"), pdf("s1")]);
    expect(openBeside({ ...trio, focused: 2 }, "c", pdf("s1"))?.panes).toEqual([entry("a"), pdf("s1"), entry("c")]);
  });
});

describe("besideOutcome", () => {
  const withPdf: Split = { panes: [entry("a"), pdf("s1")], focused: 0, ratios: [0.5] };
  it.each([
    ["no split, something new", null, "a", entry("b"), "adds", 1],
    ["no split, the open entry", null, "a", entry("a"), "focuses", 0],
    ["no split, nothing open", null, "", pdf("s1"), "focuses", 0],
    ["already shown", trio, "b", entry("c"), "focuses", 2],
    ["a pdf beside a pdf", withPdf, "a", pdf("s2"), "replaces-pdf", 1],
    ["room for another", pair, "b", pdf("s1"), "adds", 2],
    ["full, an entry", trio, "b", entry("d"), "replaces-pane", 1],
    ["full, a pdf", { ...trio, focused: 2 }, "c", pdf("s1"), "replaces-pane", 1],
  ] as const)("%s", (_name, split, active, target, kind, pane) => {
    expect(besideOutcome(split, active, target)).toEqual({ kind, pane });
  });
  it("agrees with openBeside", () => {
    const layouts: (Split | null)[] = [
      null,
      pair,
      withPdf,
      ...[0, 1, 2].map((focused) => ({ ...trio, focused })),
      ...[0, 1].map((focused) => ({ ...trio, panes: [entry("a"), entry("b"), pdf("s1")], focused })),
    ];
    const targets: PaneContent[] = [entry("a"), entry("b"), entry("c"), entry("d"), pdf("s1"), pdf("s2")];
    for (const split of layouts)
      for (const target of targets) {
        const active = split ? activeOf(split) : "a";
        const before = split?.panes ?? [entry(active)];
        const after = openBeside(split, active, target)?.panes ?? before;
        const { kind, pane } = besideOutcome(split, active, target);
        const why = JSON.stringify({ split, target, kind, pane });
        const changed = after.flatMap((content, i) => (JSON.stringify(content) === JSON.stringify(before[i]) ? [] : [i]));
        expect(changed, why).toEqual(kind === "focuses" ? [] : [pane]);
        expect(after.length, why).toBe(before.length + (kind === "adds" ? 1 : 0));
        if (kind !== "focuses") expect(after[pane], why).toEqual(target);
      }
  });
});

describe("wouldAddPane", () => {
  it("says whether opening beside makes a new pane", () => {
    expect(wouldAddPane(null, entry("b"))).toBe(true);
    expect(wouldAddPane(pair, entry("c"))).toBe(true);
    expect(wouldAddPane(pair, entry("a"))).toBe(false);
    expect(wouldAddPane(trio, entry("d"))).toBe(false);
    expect(wouldAddPane({ panes: [entry("a"), pdf("s1")], focused: 0, ratios: [0.5] }, pdf("s2"))).toBe(false);
  });
});

describe("focusPane", () => {
  it("moves focus and keeps identity when nothing changes", () => {
    expect(focusPane(pair, 0)).toEqual({ ...pair, focused: 0 });
    expect(focusPane(pair, 1)).toBe(pair);
    expect(focusPane(pair, 5)).toBe(pair);
  });
  it("never focuses a pdf pane", () => {
    const withPdf: Split = { panes: [entry("a"), pdf("s1")], focused: 0, ratios: [0.5] };
    expect(focusPane(withPdf, 1)).toBe(withPdf);
  });
});

describe("select", () => {
  it("moves focus to the pane that already shows the entry", () => {
    expect(select(pair, "a")).toEqual({ ...pair, focused: 0 });
    expect(select({ ...pair, focused: 0 }, "b")).toEqual(pair);
    expect(select(pair, "b")).toBe(pair);
    expect(select(trio, "c")).toEqual({ ...trio, focused: 2 });
  });
  it("replaces the focused pane's entry otherwise", () => {
    expect(select(pair, "c")).toEqual({ ...pair, panes: [entry("a"), entry("c")] });
    expect(select({ ...pair, focused: 0 }, "c")).toEqual({ ...pair, panes: [entry("c"), entry("b")], focused: 0 });
    expect(select(trio, "d").panes).toEqual([entry("a"), entry("d"), entry("c")]);
  });
  it("replaces the entry pane when the other pane holds a pdf", () => {
    const withPdf: Split = { panes: [entry("a"), pdf("s1")], focused: 0, ratios: [0.5] };
    expect(select(withPdf, "c")).toEqual({ ...withPdf, panes: [entry("c"), pdf("s1")] });
  });
});

describe("activeOf", () => {
  it("returns the focused pane's entry", () => {
    expect(activeOf(pair)).toBe("b");
    expect(activeOf({ ...pair, focused: 0 })).toBe("a");
    expect(activeOf(trio)).toBe("b");
    expect(activeOf({ panes: [entry("a"), pdf("s1")], focused: 0, ratios: [0.5] })).toBe("a");
  });
});

describe("closePane", () => {
  it("ends a two-pane split and keeps the other pane's entry", () => {
    expect(closePane(pair, 1)).toEqual({ split: null, active: "a" });
    expect(closePane(pair, 0)).toEqual({ split: null, active: "b" });
  });
  it("leaves the other two panes in order when one of three closes", () => {
    const first = closePane(trio, 0).split!;
    expect(first.panes).toEqual([entry("b"), entry("c")]);
    expect(first.focused).toBe(0);
    const middle = closePane(trio, 1);
    expect(middle.split!.panes).toEqual([entry("a"), entry("c")]);
    expect(middle.active).toBe("a");
    const last = closePane({ ...trio, focused: 2 }, 2);
    expect(last.split!.panes).toEqual([entry("a"), entry("b")]);
    expect(last.active).toBe("b");
  });
  it("keeps focus on the same pane when an earlier pane closes", () => {
    const next = closePane({ ...trio, focused: 2 }, 0).split!;
    expect(next.panes[next.focused]).toEqual(entry("c"));
  });
  it("gives the closed pane's width to its neighbour and keeps the shares at one", () => {
    const next = closePane({ ...trio, ratios: [0.2, 0.3] }, 1).split!;
    expect(shares(next)[0] + shares(next)[1]).toBeCloseTo(1, 9);
    expect(next.ratios).toHaveLength(1);
  });
  it("refuses to close the only entry pane", () => {
    const withPdf: Split = { panes: [entry("a"), pdf("s1")], focused: 0, ratios: [0.5] };
    expect(canClose(withPdf, 0)).toBe(false);
    expect(canClose(withPdf, 1)).toBe(true);
    expect(closePane(withPdf, 0).split).toBe(withPdf);
    expect(closePane(withPdf, 1)).toEqual({ split: null, active: "a" });
  });
  it("never leaves focus on a pdf pane", () => {
    const mixed: Split = { panes: [entry("a"), pdf("s1"), entry("b")], focused: 2, ratios: [0.3, 0.3] };
    const next = closePane(mixed, 2).split!;
    expect(next.panes[next.focused]).toEqual(entry("a"));
  });
});

describe("setDivider", () => {
  it("moves the only divider of two panes within a quarter and three quarters", () => {
    expect(setDivider(pair, 0, 0.6).ratios).toEqual([0.6]);
    expect(setDivider(pair, 0, 0.1).ratios).toEqual([0.25]);
    expect(setDivider(pair, 0, 0.95).ratios).toEqual([0.75]);
  });
  it("moves one divider of three and leaves the other where it was", () => {
    const moved = setDivider(trio, 0, 0.4);
    expect(moved.ratios[0]).toBeCloseTo(0.4, 9);
    expect(moved.ratios[0] + moved.ratios[1]).toBeCloseTo(0.6, 9);
    const right = setDivider(trio, 1, 0.8);
    expect(right.ratios[0]).toBe(0.3);
    expect(right.ratios[0] + right.ratios[1]).toBeCloseTo(0.8, 9);
  });
  it("never lets a pane shrink under a fifth among three", () => {
    const squeezed = setDivider(trio, 0, 0.9);
    for (const share of shares(squeezed)) expect(share).toBeGreaterThanOrEqual(0.2 - 1e-9);
    const other = setDivider(trio, 1, 0.1);
    for (const share of shares(other)) expect(share).toBeGreaterThanOrEqual(0.2 - 1e-9);
  });
  it("ignores a divider that does not exist", () => {
    expect(setDivider(pair, 1, 0.5)).toBe(pair);
  });
});

describe("prune", () => {
  it("keeps a split whose panes still exist", () => {
    expect(prune(pair, ids, sources)).toBe(pair);
    expect(prune(null, ids, sources)).toBeNull();
  });
  it("closes a two-pane split when either pane's content is gone", () => {
    expect(prune(pair, ["a"], sources)).toBeNull();
    expect(prune(pair, ["b"], sources)).toBeNull();
    expect(prune({ panes: [entry("a"), pdf("s1")], focused: 0, ratios: [0.5] }, ids, [])).toBeNull();
  });
  it("drops only the missing pane of three and keeps the others", () => {
    const next = prune(trio, ["a", "c"], sources)!;
    expect(next.panes).toEqual([entry("a"), entry("c")]);
    expect(next.focused).toBe(0);
    expect(shares(next)[0] + shares(next)[1]).toBeCloseTo(1, 9);
    expect(prune(trio, ["a"], sources)).toBeNull();
    expect(prune({ ...trio, focused: 2 }, ["a", "b"], sources)?.panes).toEqual([entry("a"), entry("b")]);
  });
  it("closes a split with no entry pane left", () => {
    const mixed: Split = { panes: [entry("a"), pdf("s1"), pdf("s2")], focused: 0, ratios: [0.3, 0.3] };
    expect(prune(mixed, [], ["s1", "s2"])).toBeNull();
  });
});

describe("pdfHolderIds", () => {
  it("lists only sources that still hold a pdf, plus standalone pdfs", () => {
    const research = { sources: [{ id: "s1", pdf: { assetId: "x" } }, { id: "s2" }], pdfs: [{ id: "p1" }] };
    expect(pdfHolderIds(research)).toEqual(["s1", "p1"]);
    expect(pdfHolderIds(undefined)).toEqual([]);
  });
  it("closes a pdf pane whose source lost its pdf", () => {
    const withPdf: Split = { panes: [entry("a"), pdf("s2")], focused: 0, ratios: [0.5] };
    const research = { sources: [{ id: "s2" }] };
    expect(prune(withPdf, ["a"], pdfHolderIds(research))).toBeNull();
  });
});

describe("split storage", () => {
  const read = (split: unknown, extra: Record<string, string> = {}) =>
    readSplit(memory({ [splitKey("p")]: JSON.stringify(split), ...extra }), "p", ids, sources);
  it("round-trips two and three panes and removes", () => {
    const store = memory();
    writeSplit(store, "p", pair);
    expect(readSplit(store, "p", ids, sources)).toEqual(pair);
    writeSplit(store, "p", trio);
    expect(readSplit(store, "p", ids, sources)).toEqual(trio);
    writeSplit(store, "p", null);
    expect(store.data.has(splitKey("p"))).toBe(false);
    expect(readSplit(store, "p", ids, sources)).toBeNull();
  });
  it("reads the two-pane shape stored before three panes, seeding the first divider from the global ratio", () => {
    const old = { left: "a", right: { kind: "entry", id: "b" }, focused: "right" };
    expect(read(old)).toEqual(pair);
    expect(read(old, { [SPLIT_RATIO_KEY]: "0.6" })).toEqual({ ...pair, ratios: [0.6] });
    expect(read({ ...old, focused: "left" })).toEqual({ ...pair, focused: 0 });
    const withPdf = { left: "a", right: { kind: "pdf", sourceId: "s1" }, focused: "left" };
    expect(read(withPdf, { [SPLIT_RATIO_KEY]: "0.4" })).toEqual({
      panes: [entry("a"), pdf("s1")],
      focused: 0,
      ratios: [0.4],
    });
  });
  it("never restores focus onto a pdf pane", () => {
    const stored = { left: "a", right: { kind: "pdf", sourceId: "s1" }, focused: "right" };
    expect(read(stored)).toEqual({ panes: [entry("a"), pdf("s1")], focused: 0, ratios: [0.5] });
    expect(read({ panes: [entry("a"), pdf("s1")], focused: 1, ratios: [0.5] })?.focused).toBe(0);
  });
  it("rejects garbage", () => {
    for (const raw of [
      "not json",
      "null",
      "42",
      "[]",
      JSON.stringify({ left: 1, right: { kind: "entry", id: "b" }, focused: "left" }),
      JSON.stringify({ left: "a", right: { kind: "video", id: "b" }, focused: "left" }),
      JSON.stringify({ left: "a", right: { kind: "entry", id: "b" }, focused: "middle" }),
      JSON.stringify({ left: "a", right: "b", focused: "left" }),
      JSON.stringify({ panes: [entry("a")], focused: 0, ratios: [] }),
      JSON.stringify({ panes: [entry("a"), entry("b"), entry("c"), entry("d")], focused: 0, ratios: [0.2, 0.2, 0.2] }),
      JSON.stringify({ panes: [entry("a"), { kind: "video" }], focused: 0, ratios: [0.5] }),
      JSON.stringify({ panes: [entry("a"), entry("b")], focused: 2, ratios: [0.5] }),
      JSON.stringify({ panes: [entry("a"), entry("b")], focused: "left", ratios: [0.5] }),
      JSON.stringify({ panes: [pdf("s1"), pdf("s1")], focused: 0, ratios: [0.5] }),
    ])
      expect(readSplit(memory({ [splitKey("p")]: raw }), "p", ids, sources)).toBeNull();
  });
  it("repairs ratios that do not fit, from the global ratio or an even split", () => {
    expect(read({ ...pair, ratios: [2] })?.ratios).toEqual([0.5]);
    expect(read({ ...pair, ratios: "x" }, { [SPLIT_RATIO_KEY]: "0.7" })?.ratios).toEqual([0.7]);
    expect(read({ ...trio, ratios: [0.9, 0.9] })?.ratios.map((r) => Math.round(r * 1000) / 1000)).toEqual([0.333, 0.333]);
    expect(read({ ...trio, ratios: [0.3] })?.ratios).toHaveLength(2);
  });
  it("rejects missing ids and the same entry twice", () => {
    expect(read({ ...pair, panes: [entry("gone"), entry("b")] })).toBeNull();
    expect(read({ ...pair, panes: [entry("a"), entry("gone")] })).toBeNull();
    expect(read({ ...pair, panes: [entry("a"), pdf("gone")] })).toBeNull();
    expect(read({ ...pair, panes: [entry("a"), entry("a")] })).toBeNull();
    expect(read({ left: "a", right: { kind: "entry", id: "a" }, focused: "left" })).toBeNull();
  });
  it("keeps the other two panes when one of three is gone", () => {
    expect(read({ ...trio, panes: [entry("a"), entry("gone"), entry("c")] })?.panes).toEqual([entry("a"), entry("c")]);
  });
  it("survives a storage that throws", () => {
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    };
    expect(readSplit(broken, "p", ids, sources)).toBeNull();
    expect(() => writeSplit(broken, "p", pair)).not.toThrow();
    expect(readSplitRatio(broken)).toBe(0.5);
    expect(() => writeSplitRatio(broken, 0.4)).not.toThrow();
  });
});

describe("split ratio", () => {
  it("defaults to a half and clamps to a quarter and three quarters", () => {
    expect(readSplitRatio(memory())).toBe(0.5);
    expect(readSplitRatio(memory({ [SPLIT_RATIO_KEY]: "garbage" }))).toBe(0.5);
    expect(readSplitRatio(memory({ [SPLIT_RATIO_KEY]: "0.1" }))).toBe(0.25);
    expect(readSplitRatio(memory({ [SPLIT_RATIO_KEY]: "0.9" }))).toBe(0.75);
    expect(readSplitRatio(memory({ [SPLIT_RATIO_KEY]: "0.6" }))).toBe(0.6);
  });
  it("writes a clamped value", () => {
    const store = memory();
    writeSplitRatio(store, 2);
    expect(readSplitRatio(store)).toBe(0.75);
    writeSplitRatio(store, 0.3);
    expect(store.data.get(SPLIT_RATIO_KEY)).toBe("0.3");
  });
});

describe("thirdPaneFits", () => {
  const two = (ratio: number): Split => ({
    panes: [{ kind: "entry", id: "a" }, { kind: "entry", id: "b" }],
    focused: 1,
    ratios: [ratio],
  });
  it("uses 420 px as the least width of every pane", () => {
    expect(MIN_PANE_WIDTH).toBe(420);
  });
  it("an even two-pane split makes three equal panes, so 1,260 px is the boundary", () => {
    expect(thirdPaneFits(two(0.5), 1260)).toBe(true);
    expect(thirdPaneFits(two(0.5), 1259)).toBe(false);
    expect(thirdPaneFits(two(0.5), 1800)).toBe(true);
    expect(thirdPaneFits(two(0.5), 1000)).toBe(false);
  });
  it("measures the shares withExtraPane gives, not a third of the width", () => {
    // 0.25 kept in two thirds is 0.1667, lifted to the 0.2 floor: shares 0.2, 0.5, 0.3.
    const small = two(0.25);
    expect(thirdPaneFits(small, 2100)).toBe(true);
    expect(thirdPaneFits(small, 2099)).toBe(false);
    // A 0.75 left pane keeps 0.5; the 0.25 pane becomes 0.1667, lifted to 0.2: shares 0.5, 0.2, 0.3.
    const wide = two(0.75);
    expect(openBeside(wide, "a", { kind: "entry", id: "c" })!.ratios).toEqual([0.5, 0.2]);
    expect(thirdPaneFits(wide, 2100)).toBe(true);
    expect(thirdPaneFits(wide, 2099)).toBe(false);
  });
});
