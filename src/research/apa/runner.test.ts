import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApaFormatted, ApaInput } from "./types";
import { apaInputKey } from "./types";

vi.setConfig({ testTimeout: 20_000 });

// The engine is replaced by a counter: these tests are about when it is called, not what it prints.
const engine = vi.hoisted(() => ({ calls: [] as unknown[], loads: 0, failWith: undefined as string | undefined, loadFails: false }));
const input = (title: string): ApaInput => ({
  sources: [{ id: "a", kind: "book", title, authors: ["Ann Author"], year: "2020" }],
  listIds: ["a"],
  clusters: [{ ids: ["m"], cites: [{ sourceId: "a", locator: "", narrative: false }] }],
  noteCites: [],
});
const load = async () => import("./runner");

class FakeWorker {
  static made: FakeWorker[] = [];
  static throwOnCreate = false;
  posted: unknown[] = [];
  ended = false;
  private listeners = new Map<string, ((event: unknown) => void)[]>();
  constructor(public url: URL, public options: unknown) {
    if (FakeWorker.throwOnCreate) throw new Error("no module workers here");
    FakeWorker.made.push(this);
  }
  addEventListener(type: string, listener: (event: unknown) => void) { this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]); }
  postMessage(message: unknown) { this.posted.push(message); }
  terminate() { this.ended = true; }
  emit(type: string, event: unknown = {}) { for (const listener of this.listeners.get(type) ?? []) listener(event); }
}

function mockEngine() {
  vi.doMock("./apaEngine", () => {
    if (engine.loadFails) throw new Error("chunk missing");
    engine.loads += 1;
    return {
      formatApa: (input: ApaInput): ApaFormatted => {
        engine.calls.push(input);
        return { key: JSON.stringify(input), inText: {}, inNote: {}, references: [], ...(engine.failWith ? { failed: engine.failWith } : {}) };
      },
    };
  });
}

beforeEach(() => {
  vi.resetModules();
  mockEngine();
  engine.calls.length = 0;
  engine.loads = 0;
  engine.failWith = undefined;
  engine.loadFails = false;
  FakeWorker.made = [];
  FakeWorker.throwOnCreate = false;
});
afterEach(() => vi.unstubAllGlobals());

describe("requestApa on the main thread (no Worker in the test environment)", () => {
  it("two calls with the same input call the engine once, one after the other and at the same time", async () => {
    const { requestApa } = await load();
    const [first, second] = await Promise.all([requestApa(input("One")), requestApa(input("One"))]);
    expect(second).toBe(first);
    expect(engine.calls).toHaveLength(1);
    expect(await requestApa(input("One"))).toBe(first);
    expect(engine.calls).toHaveLength(1);
  });

  it("a different input calls it again, and the result carries its own key", async () => {
    const { requestApa } = await load();
    const one = await requestApa(input("One"));
    const two = await requestApa(input("Two"));
    expect(engine.calls).toHaveLength(2);
    expect(one.key).toBe(apaInputKey(input("One")));
    expect(two.key).toBe(apaInputKey(input("Two")));
  });

  it("when A and B overlap, A's promise gets A's result but the kept latest result is B's", async () => {
    const { requestApa, latestApa } = await load();
    const a = requestApa(input("A"));
    const b = requestApa(input("B"));
    const [resultA, resultB] = await Promise.all([a, b]);
    expect(resultA.key).toBe(apaInputKey(input("A")));
    expect(resultB.key).toBe(apaInputKey(input("B")));
    expect(latestApa()).toBe(resultB);
  });

  it("an engine failure comes back as a result, never thrown", async () => {
    engine.failWith = "The reference list did not match the sources.";
    const { requestApa } = await load();
    const result = await requestApa(input("One"));
    expect(result.failed).toBe("The reference list did not match the sources.");
  });

  it("the engine file is not loaded until the first request", async () => {
    const { requestApa } = await load();
    expect(engine.loads).toBe(0);
    await requestApa(input("One"));
    expect(engine.loads).toBe(1);
  });

  it("an engine file that will not load comes back as a failed result, and the next try loads it again", async () => {
    engine.loadFails = true;
    const { requestApa } = await load();
    const failed = await requestApa(input("One"));
    expect(failed.failed).toBeTruthy();
    engine.loadFails = false;
    const retry = await requestApa(input("One"));
    expect(retry.failed).toBeUndefined();
  });
});

describe("requestApa with a Worker", () => {
  const answer = (worker: FakeWorker, request: unknown): ApaFormatted => {
    const sent = (request as { input: ApaInput }).input;
    const result: ApaFormatted = { key: apaInputKey(sent), inText: { m: [{ text: "(Author, 2020)" }] }, inNote: {}, references: [] };
    worker.emit("message", { data: result });
    return result;
  };

  it("sends the input to one module worker and resolves with its answer, without loading the engine here", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    const { requestApa } = await load();
    const pending = requestApa(input("One"));
    expect(FakeWorker.made).toHaveLength(1);
    expect(FakeWorker.made[0].options).toEqual({ type: "module" });
    expect(FakeWorker.made[0].url.pathname.endsWith("/apaWorker.ts")).toBe(true);
    expect(FakeWorker.made[0].posted).toEqual([{ input: input("One") }]);
    const result = answer(FakeWorker.made[0], FakeWorker.made[0].posted[0]);
    expect(await pending).toEqual(result);
    const second = requestApa(input("Two"));
    expect(FakeWorker.made).toHaveLength(1);
    answer(FakeWorker.made[0], FakeWorker.made[0].posted[1]);
    await second;
    expect(engine.loads).toBe(0);
  });

  it("an older request that is answered after a newer one never replaces the latest result", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    const { requestApa, latestApa } = await load();
    const older = requestApa(input("A"));
    const newer = requestApa(input("B"));
    const [worker] = FakeWorker.made;
    const resultB = answer(worker, worker.posted[1]);
    await newer;
    expect(latestApa()).toEqual(resultB);
    const resultA = answer(worker, worker.posted[0]);
    expect(await older).toEqual(resultA);
    expect(latestApa()).toEqual(resultB);
  });

  it("a worker that cannot be created falls back to the main thread", async () => {
    FakeWorker.throwOnCreate = true;
    vi.stubGlobal("Worker", FakeWorker);
    const { requestApa } = await load();
    const result = await requestApa(input("One"));
    expect(result.failed).toBeUndefined();
    expect(engine.calls).toHaveLength(1);
  });

  it("a worker that errors is given up: waiting requests and later ones run on the main thread", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    const { requestApa } = await load();
    const pending = requestApa(input("One"));
    FakeWorker.made[0].emit("error");
    const result = await pending;
    expect(result.key).toBe(apaInputKey(input("One")));
    expect(FakeWorker.made[0].ended).toBe(true);
    await requestApa(input("Two"));
    expect(FakeWorker.made).toHaveLength(1);
    expect(engine.calls).toHaveLength(2);
  });
});
