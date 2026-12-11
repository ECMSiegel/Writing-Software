import { apaInputKey, type ApaFormatted, type ApaInput } from "./types";

// Formats an APA paper off the typing path: in one module worker when the page can start one, otherwise on the
// main thread. The engine is only ever loaded from here by `import()`, so a Chicago project never fetches it.

const KEPT_RESULTS = 4;
const finished = new Map<string, ApaFormatted>();
const running = new Map<string, Promise<ApaFormatted>>();
let newestKey: string | undefined;
let latest: ApaFormatted | undefined;

let worker: Worker | undefined;
let workerBroken = false;
const waiting = new Map<string, { resolve: (result: ApaFormatted) => void; reject: () => void }>();

function startWorker(): Worker | undefined {
  if (worker) return worker;
  if (workerBroken || typeof Worker === "undefined") return undefined;
  try {
    const started = new Worker(new URL("./apaWorker.ts", import.meta.url), { type: "module" });
    started.addEventListener("message", (event: MessageEvent<ApaFormatted>) => {
      waiting.get(event.data.key)?.resolve(event.data);
      waiting.delete(event.data.key);
    });
    // A worker that cannot load or crashes is given up for good: every waiting request is redone on the main thread.
    started.addEventListener("error", () => {
      workerBroken = true;
      worker = undefined;
      started.terminate();
      for (const request of waiting.values()) request.reject();
      waiting.clear();
    });
    return (worker = started);
  } catch {
    workerBroken = true;
    return undefined;
  }
}

async function onMainThread(input: ApaInput): Promise<ApaFormatted> {
  const { formatApa } = await import("./apaEngine");
  return formatApa(input);
}

function viaWorker(input: ApaInput, key: string): Promise<ApaFormatted> | undefined {
  const active = startWorker();
  if (!active) return undefined;
  return new Promise<ApaFormatted>((resolve, reject) => {
    waiting.set(key, { resolve, reject });
    active.postMessage({ input });
  });
}

// A load failure (the engine file would not load) may pass on a retry, so it is never kept; an engine answer always is.
const loadFailures = new WeakSet<ApaFormatted>();
function loadFailure(key: string, error: unknown): ApaFormatted {
  const result: ApaFormatted = {
    key,
    inText: {},
    inNote: {},
    references: [],
    failed: error instanceof Error && error.message ? error.message : "The APA formatting could not be loaded.",
  };
  loadFailures.add(result);
  return result;
}

async function compute(input: ApaInput, key: string): Promise<ApaFormatted> {
  try {
    const remote = viaWorker(input, key);
    if (remote) {
      try { return await remote; } catch { /* the worker broke: carry on below */ }
    }
    return await onMainThread(input);
  } catch (error) {
    return loadFailure(key, error);
  }
}

/** Formats the whole paper for this input. Never rejects: a failure is a result with `failed` set. */
export function requestApa(input: ApaInput): Promise<ApaFormatted> {
  const key = apaInputKey(input);
  newestKey = key;
  const settle = (result: ApaFormatted) => {
    if (key === newestKey) latest = result;
    return result;
  };
  const kept = finished.get(key);
  if (kept) return Promise.resolve(settle(kept));
  let request = running.get(key);
  if (!request) {
    request = compute(input, key).then((result) => {
      running.delete(key);
      if (!loadFailures.has(result)) finished.set(key, result);
      if (finished.size > KEPT_RESULTS) finished.delete(finished.keys().next().value!);
      return result;
    });
    running.set(key, request);
  }
  return request.then(settle);
}

/** The result of the newest request that has finished (an older request that ends late never replaces it). */
export function latestApa(): ApaFormatted | undefined {
  return latest;
}
