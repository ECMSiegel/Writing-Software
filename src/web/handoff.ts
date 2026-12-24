// "Use it here": how the tab that holds the writer lock hands it to another (CONTRACTS K2, K3.2). The asking tab
// sends `ask` and waits in line for the lock; the holder answers `working`, saves, and only then leaves, which is
// what lets go. Whatever arrives for a request that was given up changes nothing.
import { holdEdits, saveEverything, STILL_TYPING } from "../app/saveGate";
import { wordsOf } from "../save-queue";
import { waitForWriterLock, type WriterLock } from "./writerLock";

/** How long the asking tab waits for `working`; an `ask` older than this is not answered. */
export const ASK_MS = 10_000;
/** How long the asking tab waits for the lock after `working`, and the holder stays ready to leave. */
export const WORK_MS = 60_000;

export type Message =
  | { type: "ask"; id: string; at: number }
  | { type: "working"; id: string }
  | { type: "refused"; id: string; reason: string }
  | { type: "cancel"; id: string };

/** The channel, the clock and the lock: the browser's, or a test's. */
export type Io = {
  channel(): { postMessage(message: Message): void; close(): void; onmessage: ((e: { data: Message }) => void) | null };
  id(): string;
  now(): number;
  /** Runs `run` after `ms`; the answer stops that. */
  after(ms: number, run: () => void): () => void;
  lock(signal: AbortSignal): Promise<WriterLock>;
};
const browser: Io = {
  channel: () => new BroadcastChannel("folio.handoff") as unknown as ReturnType<Io["channel"]>,
  id: () => crypto.randomUUID(),
  now: () => Date.now(),
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
  lock: waitForWriterLock,
};

const refusals = new Set<{ reason: string }>();
/** Until the answer is called, every ask is refused with `reason` (while this browser is being emptied, say). */
export function refuseHandoff(reason: string): () => void {
  const refusal = { reason };
  refusals.add(refusal);
  return () => void refusals.delete(refusal);
}

export type Given = { saved: true; leave(): Promise<void>; stay(): void } | { saved: false; message: string };
/** `givenUp` is aborted when the asking tab no longer waits. */
export type Give = (givenUp?: AbortSignal) => Promise<Given>;

/** saveEverything's words for writing left from before, which only opening its project saves. */
const NOT_OPENED = "has changes that are not saved yet.";

/**
 * The holder's side of K2: hold edits, save everything, and offer to leave only when that answered `saved`. `leave`
 * ends the page, the hold still on. Every other way out releases it, at once when the asker gives up while this saves.
 */
export function handOver(leave: () => void, k2 = { holdEdits, saveEverything }): Give {
  return async (givenUp) => {
    const release = await k2.holdEdits();
    if (!release) return { saved: false, message: STILL_TYPING };
    if (givenUp?.aborted) release();
    givenUp?.addEventListener("abort", release);
    try {
      const all = await k2.saveEverything();
      if (all.saved) return { saved: true, stay: release, leave: async () => leave() };
      release();
      const hint = all.message.includes(NOT_OPENED) ? " Open that project's tab there, then try again." : "";
      return { saved: false, message: all.message + hint };
    } catch (e) {
      release();
      throw e;
    }
  };
}

/** Answers other tabs while this one holds the lock, one ask at a time. The answer stops that. */
export function serveHandoff(give: Give, io: Io = browser): () => void {
  const channel = io.channel();
  const cancelled = new Set<string>();
  let working: { id: string; givenUp: AbortController } | null = null;
  const say = (message: Message) => {
    try {
      channel.postMessage(message);
    } catch {
      // closed: this tab has stopped serving
    }
  };
  const hand = async (id: string, givenUp: AbortSignal) => {
    let given: Given | undefined;
    try {
      given = await give(givenUp);
      if (!given.saved) say({ type: "refused", id, reason: given.message });
      else if (cancelled.has(id)) given.stay();
      else await given.leave();
    } catch (e) {
      if (given?.saved) given.stay();
      say({ type: "refused", id, reason: wordsOf(e) });
    }
  };
  channel.onmessage = ({ data }) => {
    if (data.type === "cancel") {
      cancelled.add(data.id);
      if (working?.id === data.id) working.givenUp.abort();
    }
    // An ask read late (this tab was frozen) has been given up by the tab that sent it.
    if (data.type !== "ask" || working || cancelled.has(data.id) || io.now() - data.at > ASK_MS) return;
    const { id } = data;
    const [refusal] = refusals;
    if (refusal) return say({ type: "refused", id, reason: refusal.reason });
    const givenUp = new AbortController();
    working = { id, givenUp };
    say({ type: "working", id });
    // A tab that was closed while this one saves sends no cancel: give up when it would have.
    const stopClock = io.after(WORK_MS, () => {
      cancelled.add(id);
      givenUp.abort();
    });
    void hand(id, givenUp.signal).finally(() => {
      stopClock();
      working = null;
    });
  };
  return () => {
    channel.onmessage = null;
    channel.close();
  };
}

export type Outcome = WriterLock | { refused: string } | "not-answering";

/** Asks the holder for the lock. The outcome comes once; whatever arrives after it changes nothing. */
export function requestHandoff(io: Io = browser): { cancel(): void; outcome: Promise<Outcome> } {
  const channel = io.channel();
  const id = io.id();
  const inLine = new AbortController();
  let done = false;
  let stopClock = () => {};
  let answer: (outcome: Outcome) => void = () => {};
  const outcome = new Promise<Outcome>((resolve) => (answer = resolve));
  const end = (result: Outcome) => {
    if (done) return;
    done = true;
    stopClock();
    // Without the lock, the request leaves the line and the holder is told not to let go for it.
    if (result === "not-answering" || "refused" in result) {
      inLine.abort();
      channel.postMessage({ type: "cancel", id });
    }
    channel.close();
    answer(result);
  };
  stopClock = io.after(ASK_MS, () => end("not-answering"));
  channel.onmessage = ({ data }) => {
    if (done || data.id !== id) return;
    if (data.type === "refused") end({ refused: data.reason });
    if (data.type === "working") {
      stopClock();
      stopClock = io.after(WORK_MS, () => end("not-answering"));
    }
  };
  io.lock(inLine.signal).then(
    // Granted to a request already given up: let go at once.
    (lock) => (done ? lock.release() : end(lock)),
    (e) => end({ refused: wordsOf(e) }),
  );
  channel.postMessage({ type: "ask", id, at: io.now() });
  return { cancel: () => end("not-answering"), outcome };
}
