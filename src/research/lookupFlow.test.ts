import { describe, expect, it } from "vitest";
import { runLookupFlow, sameRun, type LookupFlowSteps } from "./lookupFlow";

const copy = { assetId: "a1", fetchedAt: "2026-12-02T00:00:00.000Z" };
function make(over: Partial<LookupFlowSteps> = {}) {
  const log: string[] = [];
  const steps: LookupFlowSteps = {
    alive: () => true,
    addSource: () => { log.push("add"); },
    flush: async () => { log.push("flush"); },
    keep: async () => { log.push("keep"); return copy; },
    stillThere: () => true,
    patch: () => { log.push("patch"); },
    ...over,
  };
  return { log, steps };
}

describe("runLookupFlow", () => {
  it("adds the source, saves, keeps the copy, patches, saves again, in that order", async () => {
    const { log, steps } = make();
    expect(await runLookupFlow(steps, true)).toBe("kept");
    expect(log).toEqual(["add", "flush", "keep", "patch", "flush"]);
  });
  it("only adds the source when no page copy is wanted (no flush, no keep)", async () => {
    const { log, steps } = make();
    expect(await runLookupFlow(steps, false)).toBe("none");
    expect(log).toEqual(["add"]);
  });
  it("keeps the source when the copy cannot be kept and writes no reference", async () => {
    const { log, steps } = make({ keep: async () => { log.push("keep"); throw new Error("no"); } });
    expect(await runLookupFlow(steps, true)).toBe("failed");
    expect(log).toEqual(["add", "flush", "keep"]);
  });
  it("does not patch a source that was deleted during the wait, and does not call it kept", async () => {
    const { log, steps } = make({ stillThere: () => false });
    expect(await runLookupFlow(steps, true)).toBe("removed");
    expect(log).toEqual(["add", "flush", "keep"]);
  });
  it("calls the copy kept when only the second save fails (the reference and the bytes are both there)", async () => {
    let saves = 0;
    const { log, steps } = make({ flush: async () => { log.push("flush"); if (++saves === 2) throw new Error("disk"); } });
    expect(await runLookupFlow(steps, true)).toBe("kept");
    expect(log).toEqual(["add", "flush", "keep", "patch", "flush"]);
  });
});

describe("a lookup bound to the panel and project it started in", () => {
  it("writes nothing when the panel closed before the answer came", async () => {
    const mounted = { current: true }, project = { current: "alpha" as string | undefined };
    const alive = sameRun(mounted, project, "alpha");
    mounted.current = false;
    const { log, steps } = make({ alive });
    expect(await runLookupFlow(steps, true)).toBe("stopped");
    expect(log).toEqual([]);
  });
  it("writes nothing when another project is open before the source is added", async () => {
    const mounted = { current: true }, project = { current: "alpha" as string | undefined };
    const alive = sameRun(mounted, project, "alpha");
    project.current = "other";
    const { log, steps } = make({ alive });
    expect(await runLookupFlow(steps, false)).toBe("stopped");
    expect(log).toEqual([]);
  });
  it("does not patch when another project opens between keeping the copy and writing its reference", async () => {
    const mounted = { current: true }, project = { current: "alpha" as string | undefined };
    const alive = sameRun(mounted, project, "alpha");
    const { log, steps } = make({ alive, keep: async () => { log.push("keep"); project.current = "other"; return copy; } });
    expect(await runLookupFlow(steps, true)).toBe("stopped");
    expect(log).toEqual(["add", "flush", "keep"]);
  });
  it("does not store the copy when the panel closed during the first save", async () => {
    const mounted = { current: true }, project = { current: "alpha" as string | undefined };
    const alive = sameRun(mounted, project, "alpha");
    const { log, steps } = make({ alive, flush: async () => { log.push("flush"); mounted.current = false; } });
    expect(await runLookupFlow(steps, true)).toBe("stopped");
    expect(log).toEqual(["add", "flush"]);
  });
});
