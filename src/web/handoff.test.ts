import { describe, expect, it } from "vitest";
import { STILL_TYPING } from "../app/saveGate";
import { ASK_MS, WORK_MS, handOver, refuseHandoff, requestHandoff, serveHandoff, type Io, type Message } from "./handoff";
import type { WriterLock } from "./writerLock";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
type Saved = Awaited<ReturnType<typeof import("../app/saveGate").saveEverything>>;
const SAVED: Saved = { saved: true, revisions: {} };

/** A channel, a clock and a lock that the test works by hand. */
function fake(now = 0) {
  const posted: Message[] = [];
  const timers: { ms: number; run: () => void; on: boolean }[] = [];
  let closed = false;
  let grant: (lock: WriterLock) => void = () => {};
  let fail: (e: unknown) => void = () => {};
  let signal: AbortSignal | undefined;
  const channel: ReturnType<Io["channel"]> = {
    onmessage: null,
    close: () => void (closed = true),
    postMessage: (message) => {
      if (closed) throw new Error("the channel is closed");
      posted.push(message);
    },
  };
  const io: Io = {
    channel: () => channel,
    id: () => "one",
    now: () => now,
    after: (ms, run) => {
      const timer = { ms, run, on: true };
      timers.push(timer);
      return () => void (timer.on = false);
    },
    lock: (s) => {
      signal = s;
      return new Promise((resolve, reject) => ((grant = resolve), (fail = reject)));
    },
  };
  return {
    io, posted, timers,
    hear: (data: Message) => channel.onmessage?.({ data }),
    closed: () => closed,
    signal: () => signal!,
    grant: (lock: WriterLock) => grant(lock),
    fail: (e: unknown) => fail(e),
    running: () => timers.filter((t) => t.on).map((t) => t.ms),
  };
}

/** A holding tab: what its hold and its save answer is the test's, and it records what it did. */
function holder(options: { held?: boolean; save?: () => Promise<Saved>; leave?: () => void } = {}) {
  const did: string[] = [];
  const give = handOver(
    () => {
      options.leave?.();
      did.push("left");
    },
    {
      holdEdits: async () => (options.held === false ? null : () => void did.push("released")),
      saveEverything: options.save ?? (async () => SAVED),
    },
  );
  return { did, give };
}

const ask = (id = "one", at = 0): Message => ({ type: "ask", id, at });

describe("the tab that holds the lock", () => {
  it("saves, then leaves", async () => {
    const f = fake();
    const h = holder();
    serveHandoff(h.give, f.io);
    f.hear(ask());
    await tick();
    expect(f.posted).toEqual([{ type: "working", id: "one" }]);
    expect(h.did).toEqual(["left"]);
  });

  it("does not answer a request that was given up: read late, or cancelled before it", async () => {
    const f = fake(ASK_MS + 1);
    const h = holder();
    serveHandoff(h.give, f.io);
    f.hear(ask("late", 0));
    f.hear({ type: "cancel", id: "gone" });
    f.hear(ask("gone", ASK_MS + 1));
    await tick();
    expect(f.posted).toEqual([]);
    expect(h.did).toEqual([]);
  });

  it("releases its hold at once and stays when the asker gives up while it saves", async () => {
    const f = fake();
    let saved: (answer: Saved) => void = () => {};
    const h = holder({ save: () => new Promise((resolve) => (saved = resolve)) });
    serveHandoff(h.give, f.io);
    f.hear(ask());
    f.hear(ask("two"));
    await tick();
    f.hear({ type: "cancel", id: "one" });
    expect(h.did).toEqual(["released"]);
    saved(SAVED);
    await tick();
    expect(h.did).not.toContain("left");
    expect(f.posted).toEqual([{ type: "working", id: "one" }]);
  });

  it("gives its hold back after a minute when saving hangs and nobody is left to say so", async () => {
    const f = fake();
    let saved: (answer: Saved) => void = () => {};
    const h = holder({ save: () => new Promise((resolve) => (saved = resolve)) });
    serveHandoff(h.give, f.io);
    f.hear(ask());
    await tick();
    expect(f.running()).toEqual([WORK_MS]);
    f.timers[0]!.run();
    expect(h.did).toEqual(["released"]);
    saved(SAVED);
    await tick();
    expect(h.did).not.toContain("left");
    expect(f.running()).toEqual([]);
  });

  it("says why it stays: a letter being composed, writing not saved, a project never opened here", async () => {
    const said = async (h: ReturnType<typeof holder>) => {
      const f = fake();
      serveHandoff(h.give, f.io);
      f.hear(ask());
      await tick();
      return { last: f.posted.at(-1), did: h.did };
    };
    expect(await said(holder({ held: false }))).toEqual({ last: { type: "refused", id: "one", reason: STILL_TYPING }, did: [] });
    const failed = "Your writing in “A” could not be saved: full.";
    expect(await said(holder({ save: async () => ({ saved: false, message: failed }) }))).toEqual({
      last: { type: "refused", id: "one", reason: failed }, did: ["released"],
    });
    const unopened = "“B” has changes that are not saved yet.";
    expect((await said(holder({ save: async () => ({ saved: false, message: unopened }) }))).last).toEqual({
      type: "refused", id: "one", reason: `${unopened} Open that project's tab there, then try again.`,
    });
  });

  it("releases its hold when saving or leaving throws", async () => {
    for (const h of [
      holder({ save: () => Promise.reject(new Error("broke")) }),
      holder({ leave: () => { throw new Error("broke"); } }),
    ]) {
      const f = fake();
      serveHandoff(h.give, f.io);
      f.hear(ask());
      await tick();
      expect(h.did).toEqual(["released"]);
      expect(f.posted.at(-1)).toEqual({ type: "refused", id: "one", reason: "broke" });
    }
  });

  it("refuses every request while told to, and answers again afterwards", async () => {
    const f = fake();
    const h = holder();
    serveHandoff(h.give, f.io);
    const done = refuseHandoff("This browser is being emptied.");
    f.hear(ask());
    await tick();
    expect(f.posted).toEqual([{ type: "refused", id: "one", reason: "This browser is being emptied." }]);
    expect(h.did).toEqual([]);
    done();
    f.hear(ask("two"));
    await tick();
    expect(h.did).toEqual(["left"]);
  });
});

describe("the tab that asks", () => {
  const lockOf = (did: string[]): WriterLock => ({ release: () => void did.push("released") });

  it("gives the holder ten seconds to answer, a minute once it works, and takes the lock", async () => {
    const f = fake(7);
    const asking = requestHandoff(f.io);
    expect(f.posted).toEqual([ask("one", 7)]);
    expect(f.running()).toEqual([ASK_MS]);
    f.hear({ type: "working", id: "one" });
    expect(f.running()).toEqual([WORK_MS]);
    const did: string[] = [];
    const lock = lockOf(did);
    f.grant(lock);
    expect(await asking.outcome).toBe(lock);
    expect([did, f.running(), f.signal().aborted, f.closed()]).toEqual([[], [], false, true]);
  });

  it("gives up after ten silent seconds: out of the line, the holder told, and nothing later counts", async () => {
    const f = fake();
    const asking = requestHandoff(f.io);
    f.timers[0]!.run();
    expect(await asking.outcome).toBe("not-answering");
    expect(f.signal().aborted).toBe(true);
    expect(f.posted.at(-1)).toEqual({ type: "cancel", id: "one" });
    f.hear({ type: "working", id: "one" });
    f.hear({ type: "refused", id: "one", reason: "late" });
    expect(f.running()).toEqual([]);
    // A lock that arrives all the same is let go at once.
    const did: string[] = [];
    f.grant(lockOf(did));
    await tick();
    expect(did).toEqual(["released"]);
  });

  it("ends the same way when the holder refuses, when it is cancelled and when the request itself fails", async () => {
    const refused = fake();
    const a = requestHandoff(refused.io);
    refused.hear({ type: "refused", id: "another", reason: "not mine" });
    refused.hear({ type: "refused", id: "one", reason: "No." });
    expect(await a.outcome).toEqual({ refused: "No." });
    expect([refused.signal().aborted, refused.posted.at(-1)]).toEqual([true, { type: "cancel", id: "one" }]);

    const cancelled = fake();
    const b = requestHandoff(cancelled.io);
    b.cancel();
    expect(await b.outcome).toBe("not-answering");
    expect(cancelled.signal().aborted).toBe(true);

    const failed = fake();
    const c = requestHandoff(failed.io);
    failed.fail(new Error("no locks here"));
    expect(await c.outcome).toEqual({ refused: "no locks here" });
  });
});
