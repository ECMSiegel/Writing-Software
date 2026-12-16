import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APA_QUIET_MS, createApaFormatter, useApaFormatted } from "./useApaFormatted";
import { apaInputKey, type ApaFormatted, type ApaInput } from "./types";

// A component's hook cannot be run with timers here (no DOM, no test renderer), so the waiting logic lives in
// createApaFormatter, which the hook wraps, and is tested on its own; the hook itself gets a first-render check.
const engine = vi.hoisted(() => ({ loads: 0 }));
vi.mock("./apaEngine", () => {
  engine.loads += 1;
  return { formatApa: () => ({ key: "", inText: {}, inNote: {}, references: [] }) };
});

const input = (title: string): ApaInput => ({
  sources: [{ id: "a", kind: "book", title, authors: ["Ann Author"], year: "2020" }],
  listIds: ["a"],
  clusters: [],
  noteCites: [],
});
const result = (title: string): ApaFormatted => ({ key: apaInputKey(input(title)), inText: {}, inNote: {}, references: [] });

/** A request the test finishes by hand, so it can end late or out of order. */
function fakeRequest() {
  const asked: { input: ApaInput; finish: (value: ApaFormatted) => void }[] = [];
  const request = vi.fn((given: ApaInput) => new Promise<ApaFormatted>((resolve) => asked.push({ input: given, finish: resolve })));
  return { asked, request };
}
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("createApaFormatter", () => {
  it("asks immediately on the first defined input", () => {
    const { request } = fakeRequest();
    const formatter = createApaFormatter(request);
    formatter.set(undefined);
    formatter.set(input("A"));
    expect(request).toHaveBeenCalledExactlyOnceWith(input("A"));
  });

  it("waits 300 ms for a change while the first answer is pending", async () => {
    const { request } = fakeRequest();
    const formatter = createApaFormatter(request);
    formatter.set(input("A"));
    await vi.advanceTimersByTimeAsync(300);
    formatter.set(input("B"));
    await vi.advanceTimersByTimeAsync(299);
    expect(request).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenLastCalledWith(input("B"));
  });

  it("after an answer asks only after the key has been unchanged for 300 ms", async () => {
    const { asked, request } = fakeRequest();
    const formatter = createApaFormatter(request);
    formatter.set(input("first"));
    await vi.advanceTimersByTimeAsync(300);
    asked[0].finish(result("first"));
    await settle();
    request.mockClear();
    formatter.set(input("A"));
    await vi.advanceTimersByTimeAsync(APA_QUIET_MS - 1);
    expect(request).not.toHaveBeenCalled();
    formatter.set(input("B"));
    await vi.advanceTimersByTimeAsync(APA_QUIET_MS - 1);
    expect(request).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toEqual(input("B"));
  });

  it("an equal input in a new object neither restarts the wait nor asks twice", async () => {
    const { request } = fakeRequest();
    const formatter = createApaFormatter(request);
    formatter.set(input("first"));
    await vi.advanceTimersByTimeAsync(300);
    request.mockClear();
    formatter.set(input("A"));
    await vi.advanceTimersByTimeAsync(200);
    formatter.set(input("A"));
    await vi.advanceTimersByTimeAsync(100);
    expect(request).toHaveBeenCalledTimes(1);
    formatter.set(input("A"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("publishes the result, tells subscribers, and keeps the last result visible while the next one runs", async () => {
    const { asked, request } = fakeRequest();
    const formatter = createApaFormatter(request);
    const heard = vi.fn();
    formatter.subscribe(heard);
    expect(formatter.get()).toBeUndefined();
    formatter.set(input("A"));
    await vi.advanceTimersByTimeAsync(APA_QUIET_MS);
    expect(formatter.get()).toBeUndefined();
    asked[0].finish(result("A"));
    await settle();
    expect(formatter.get()).toEqual(result("A"));
    expect(heard).toHaveBeenCalledTimes(1);
    formatter.set(input("B"));
    await vi.advanceTimersByTimeAsync(APA_QUIET_MS);
    expect(request).toHaveBeenCalledTimes(2);
    expect(formatter.get()).toEqual(result("A"));
    asked[1].finish(result("B"));
    await settle();
    expect(formatter.get()).toEqual(result("B"));
  });

  it("a result that arrives after a newer input was set is dropped", async () => {
    const { asked, request } = fakeRequest();
    const formatter = createApaFormatter(request);
    formatter.set(input("A"));
    await vi.advanceTimersByTimeAsync(APA_QUIET_MS);
    formatter.set(input("B"));
    await vi.advanceTimersByTimeAsync(APA_QUIET_MS);
    asked[1].finish(result("B"));
    await settle();
    asked[0].finish(result("A"));
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    expect(formatter.get()).toEqual(result("B"));
  });

  it("an undefined input clears the result, cancels the wait, and never reaches the engine", async () => {
    engine.loads = 0;
    const { asked, request } = fakeRequest();
    const formatter = createApaFormatter(request);
    formatter.set(input("A"));
    await vi.advanceTimersByTimeAsync(APA_QUIET_MS);
    asked[0].finish(result("A"));
    await settle();
    formatter.set(input("B"));
    formatter.set(undefined);
    await vi.advanceTimersByTimeAsync(5000);
    expect(request).toHaveBeenCalledTimes(1);
    expect(formatter.get()).toBeUndefined();

    // With the real runner behind it, an undefined input does not even load the engine.
    const real = createApaFormatter();
    real.set(undefined);
    await vi.advanceTimersByTimeAsync(5000);
    expect(real.get()).toBeUndefined();
    expect(engine.loads).toBe(0);
  });

  it("after dispose nothing is asked and a late result is ignored; a new set starts again", async () => {
    const { asked, request } = fakeRequest();
    const formatter = createApaFormatter(request);
    formatter.set(input("first"));
    await vi.advanceTimersByTimeAsync(300);
    request.mockClear();
    asked.length = 0;
    formatter.set(input("A"));
    formatter.dispose();
    await vi.advanceTimersByTimeAsync(1000);
    expect(request).not.toHaveBeenCalled();
    formatter.set(input("A"));
    await vi.advanceTimersByTimeAsync(APA_QUIET_MS);
    formatter.dispose();
    asked[0].finish(result("A"));
    await settle();
    expect(formatter.get()).toBeUndefined();
    formatter.set(input("A"));
    await vi.advanceTimersByTimeAsync(APA_QUIET_MS);
    expect(request).toHaveBeenCalledTimes(2);
  });
});

describe("useApaFormatted", () => {
  it("returns undefined on the first render and for an undefined input, without loading the engine", () => {
    engine.loads = 0;
    const Probe = ({ given }: { given: ApaInput | undefined }) => createElement("p", null, String(useApaFormatted(given)));
    expect(renderToStaticMarkup(createElement(Probe, { given: undefined }))).toBe("<p>undefined</p>");
    expect(renderToStaticMarkup(createElement(Probe, { given: input("A") }))).toBe("<p>undefined</p>");
    expect(engine.loads).toBe(0);
  });
});
