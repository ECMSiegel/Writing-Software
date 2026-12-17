import { describe, expect, it } from "vitest";
import { createReveal, type RevealCaret, type RevealDeps } from "./reveal";

// SC-23: a controlled fixture. Registrations (a body's editor, the pane's scroller) arrive only when a test says so,
// in the order it says, so every race before "ready" is deterministic. The log records each effect in order.
type Ed = { id: string; mount: number };

function world(ids = ["s1", "s2", "s3", "s30", "s38"]) {
  const log: string[] = [];
  const keep = new Set<string>();
  const members = new Set(ids);
  const holders = new Map<string, number>(); // id -> the live holder's mount
  const editors = new Map<string, Ed>(); // id -> the last registered editor
  let mounts = 0;
  let scroller = false;
  let project = "p1";
  let epoch = 1;
  let onPlace: (() => void) | null = null;
  const deps: RevealDeps<Ed> = {
    projectId: () => project,
    epoch: () => epoch,
    has: (id) => members.has(id),
    makeLive: (id) => { keep.add(id); log.push(`live ${id}`); },
    release: (id) => { keep.delete(id); log.push(`release ${id}`); },
    editor: (id) => {
      const e = editors.get(id);
      return e && holders.get(id) === e.mount ? e : null;
    },
    scroller: () => (scroller ? { scrollToTop: (id: string) => log.push(`scroll ${id}`) } : null),
    place: (e: Ed, caret: RevealCaret) => { log.push(`place ${e.id}#${e.mount} ${caret}`); onPlace?.(); },
    onCaret: (id) => log.push(`caret ${id}`),
  };
  const reveal = createReveal(deps);
  /** What the hook does on any registration: try the pending request, if one. */
  const poke = () => {
    const p = reveal.pending();
    if (p) reveal.tryFinish(p.request);
  };
  return {
    log, keep, members, reveal, poke,
    /** A body attaches: it becomes the live holder (superseding any older one); its editor is not ready yet. */
    attach: (id: string) => { const m = ++mounts; holders.set(id, m); return m; },
    /** A body's editor hands itself up (a delayed registration). */
    ready: (id: string, mount: number) => { editors.set(id, { id, mount }); poke(); },
    /** Attach and ready at once: a section already live. */
    live: (id: string) => { const m = ++mounts; holders.set(id, m); editors.set(id, { id, mount: m }); return m; },
    scroller: (on: boolean) => { scroller = on; if (on) poke(); },
    setProject: (id: string) => { project = id; },
    bumpEpoch: () => { epoch += 1; },
    whenPlaced: (fn: () => void) => { onPlace = fn; },
    count: (prefix: string) => log.filter((l) => l.startsWith(prefix)).length,
  };
}

describe("createReveal (SC-23)", () => {
  it("the current section, already live with the scroller ready: one scroll, placement and release, at once", () => {
    const w = world();
    const m = w.live("s2");
    w.scroller(true);
    w.reveal.start("s2", "start", "p1");
    expect(w.log).toEqual(["live s2", "scroll s2", `place s2#${m} start`, "caret s2", "release s2"]);
    expect(w.reveal.pending()).toBeNull();
    expect(w.keep.size).toBe(0);
  });

  it("an adjacent live section: the same single sequence, with the caret policy asked for", () => {
    const w = world();
    w.live("s2");
    const m3 = w.live("s3");
    w.scroller(true);
    w.reveal.start("s3", "end", "p1");
    expect(w.log).toEqual(["live s3", "scroll s3", `place s3#${m3} end`, "caret s3", "release s3"]);
  });

  it("missing scroller, then its registration: nothing until it arrives, then exactly one finish", () => {
    const w = world();
    const m = w.live("s30");
    const n = w.reveal.start("s30", "start", "p1");
    expect(w.log).toEqual(["live s30"]);
    expect(w.reveal.pending()?.request).toBe(n);
    w.scroller(true);
    expect(w.log).toEqual(["live s30", "scroll s30", `place s30#${m} start`, "caret s30", "release s30"]);
    // Later registrations and a repeated try change nothing.
    w.poke();
    expect(w.reveal.tryFinish(n)).toBe(false);
    expect(w.count("scroll")).toBe(1);
    expect(w.count("place")).toBe(1);
    expect(w.count("release")).toBe(1);
  });

  it("missing editor, then its registration: the view does not move while it waits", () => {
    const w = world();
    w.scroller(true);
    w.reveal.start("s30", "start", "p1");
    const m = w.attach("s30");
    w.poke(); // a registration of another section: still waiting
    expect(w.log).toEqual(["live s30"]);
    expect(w.keep.has("s30")).toBe(true);
    w.ready("s30", m);
    expect(w.log).toEqual(["live s30", "scroll s30", `place s30#${m} start`, "caret s30", "release s30"]);
    expect(w.keep.size).toBe(0);
  });

  it("stale generations: an editor of a retired mount is not used; the live holder's is", () => {
    const w = world();
    w.scroller(true);
    w.reveal.start("s30", "keep", "p1");
    const old = w.attach("s30");
    const now = w.attach("s30"); // the slot was replaced before the first editor arrived
    w.ready("s30", old); // the retired mount's late hand-up
    expect(w.count("scroll")).toBe(0);
    expect(w.count("place")).toBe(0);
    w.ready("s30", now);
    expect(w.log).toEqual(["live s30", "scroll s30", `place s30#${now} keep`, "caret s30", "release s30"]);
  });

  it("a stale request number does nothing, before and after a newer request", () => {
    const w = world();
    w.scroller(true);
    const first = w.reveal.start("s30", "start", "p1");
    const second = w.reveal.start("s38", "start", "p1");
    w.live("s30");
    expect(w.reveal.tryFinish(first)).toBe(false);
    expect(w.count("scroll")).toBe(0);
    const m = w.live("s38");
    expect(w.reveal.tryFinish(second)).toBe(true);
    expect(w.reveal.tryFinish(first)).toBe(false);
    expect(w.log).toEqual(["live s30", "release s30", "live s38", "scroll s38", `place s38#${m} start`, "caret s38", "release s38"]);
  });

  it("A then B then A before any is ready: each replaced one releases its own pin; only the last acts, once", () => {
    const w = world();
    w.scroller(true);
    w.reveal.start("s30", "start", "p1");
    w.reveal.start("s2", "end", "p1");
    w.reveal.start("s30", "keep", "p1");
    expect(w.log).toEqual(["live s30", "release s30", "live s2", "release s2", "live s30"]);
    expect([...w.keep]).toEqual(["s30"]);
    const m2 = w.attach("s2");
    w.ready("s2", m2); // B's editor arrives late: B was replaced, nothing happens
    expect(w.count("scroll")).toBe(0);
    const m30 = w.attach("s30");
    w.ready("s30", m30);
    expect(w.log.slice(5)).toEqual(["scroll s30", `place s30#${m30} keep`, "caret s30", "release s30"]);
    expect(w.count("scroll")).toBe(1);
    expect(w.keep.size).toBe(0);
  });

  it("A then B then A with all three live: three complete requests, each with its own single sequence", () => {
    const w = world();
    w.scroller(true);
    const a = w.live("s30");
    const b = w.live("s2");
    w.reveal.start("s30", "start", "p1");
    w.reveal.start("s2", "start", "p1");
    w.reveal.start("s30", "start", "p1");
    expect(w.log).toEqual([
      "live s30", "scroll s30", `place s30#${a} start`, "caret s30", "release s30",
      "live s2", "scroll s2", `place s2#${b} start`, "caret s2", "release s2",
      "live s30", "scroll s30", `place s30#${a} start`, "caret s30", "release s30",
    ]);
  });

  it("deletion before ready: the pending section is deleted; its late registration does nothing but release", () => {
    const w = world();
    w.scroller(true);
    w.reveal.start("s38", "start", "p1");
    const m = w.attach("s38");
    w.members.delete("s38");
    w.ready("s38", m);
    expect(w.log).toEqual(["live s38", "release s38"]);
    expect(w.reveal.pending()).toBeNull();
    // The hook's own cancel on deletion, after the fact, finds nothing to cancel.
    expect(w.reveal.cancel("deleted")).toBe(false);
    expect(w.count("release")).toBe(1);
  });

  it("deletion cancelled by the hook before any registration: released once, nothing else", () => {
    const w = world();
    w.reveal.start("s38", "start", "p1");
    w.members.delete("s38");
    expect(w.reveal.cancel("deleted")).toBe(true);
    w.scroller(true);
    w.live("s38");
    w.poke();
    expect(w.log).toEqual(["live s38", "release s38"]);
  });

  it("project switch while pending: no scroll, placement or caret in the other project; the pin is released", () => {
    const w = world();
    w.scroller(true);
    const n = w.reveal.start("s30", "start", "p1");
    w.setProject("p2");
    const m = w.attach("s30"); // the other project happens to hold an entry of the same id
    w.ready("s30", m);
    expect(w.log).toEqual(["live s30", "release s30"]);
    expect(w.reveal.tryFinish(n)).toBe(false);
    expect(w.reveal.pending()).toBeNull();
  });

  it("epoch change while pending (every editor remounted): cancelled and released, nothing placed", () => {
    const w = world();
    w.scroller(true);
    w.reveal.start("s30", "start", "p1");
    w.bumpEpoch();
    const m = w.attach("s30");
    w.ready("s30", m);
    expect(w.log).toEqual(["live s30", "release s30"]);
  });

  it("mode exit while pending: the hook cancels; later registrations do nothing", () => {
    const w = world();
    w.reveal.start("s30", "start", "p1");
    expect(w.reveal.cancel("mode")).toBe(true);
    w.scroller(true);
    w.live("s30");
    w.poke();
    expect(w.log).toEqual(["live s30", "release s30"]);
    expect(w.reveal.cancel("mode")).toBe(false);
  });

  it("the scroller unmounts while pending (missing scroller again): waits, then finishes once when it is back", () => {
    const w = world();
    w.scroller(true);
    w.scroller(false);
    w.reveal.start("s30", "start", "p1");
    const m = w.live("s30");
    w.poke();
    expect(w.count("scroll")).toBe(0);
    w.scroller(true);
    expect(w.log).toEqual(["live s30", "scroll s30", `place s30#${m} start`, "caret s30", "release s30"]);
  });

  it("re-entrant focus: a registration fired from inside the placement does not act twice", () => {
    const w = world();
    w.scroller(true);
    const m = w.live("s30");
    let inner: boolean | null = null;
    const n = w.reveal.pending()?.request;
    expect(n).toBeUndefined();
    w.whenPlaced(() => {
      w.poke();
      inner = w.reveal.tryFinish(1);
    });
    w.reveal.start("s30", "start", "p1");
    expect(inner).toBe(false);
    expect(w.log).toEqual(["live s30", "scroll s30", `place s30#${m} start`, "caret s30", "release s30"]);
  });

  it("a new request started from inside the placement runs on its own; the first moves no caret after it", () => {
    const w = world();
    w.scroller(true);
    const a = w.live("s30");
    const b = w.live("s2");
    let once = true;
    w.whenPlaced(() => {
      if (!once) return;
      once = false;
      w.reveal.start("s2", "end", "p1");
    });
    w.reveal.start("s30", "start", "p1");
    expect(w.log).toEqual([
      "live s30", "scroll s30", `place s30#${a} start`,
      "live s2", "scroll s2", `place s2#${b} end`, "caret s2", "release s2",
      "release s30",
    ]);
    expect(w.keep.size).toBe(0);
  });

  it("cancel with nothing pending releases nothing", () => {
    const w = world();
    expect(w.reveal.cancel("superseded")).toBe(false);
    expect(w.log).toEqual([]);
  });
});
