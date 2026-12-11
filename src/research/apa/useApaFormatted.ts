import { useEffect, useState, useSyncExternalStore } from "react";
import { requestApa } from "./runner";
import { apaInputKey, type ApaFormatted, type ApaInput } from "./types";

/** How long the input must stay unchanged before the engine is asked. */
export const APA_QUIET_MS = 300;

/** Holds the last finished result and asks the engine only after the input's key has been quiet for `quietMs`. */
export function createApaFormatter(request: (input: ApaInput) => Promise<ApaFormatted> = requestApa, quietMs = APA_QUIET_MS) {
  let result: ApaFormatted | undefined;
  let seenKey: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  const publish = () => listeners.forEach((listener) => listener());
  const stop = () => {
    clearTimeout(timer);
    timer = undefined;
    seenKey = undefined;
  };
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    get: () => result,
    /** The input changed (or became undefined). The last result stays visible while the next one runs. */
    set(input: ApaInput | undefined) {
      if (!input) {
        stop();
        if (result) {
          result = undefined;
          publish();
        }
        return;
      }
      const key = apaInputKey(input);
      if (key === seenKey) return;
      stop();
      seenKey = key;
      timer = setTimeout(() => {
        timer = undefined;
        void request(input).then((next) => {
          if (key !== seenKey) return;
          result = next;
          publish();
        });
      }, quietMs);
    },
    /** The component went away: nothing more is published. */
    dispose: stop,
  };
}

/** The formatted APA paper for this input, or undefined until the first one is ready (and for an undefined input). */
export function useApaFormatted(input: ApaInput | undefined): ApaFormatted | undefined {
  const [formatter] = useState(() => createApaFormatter());
  useEffect(() => () => formatter.dispose(), [formatter]);
  useEffect(() => formatter.set(input), [formatter, input]);
  const latest = useSyncExternalStore(formatter.subscribe, formatter.get, formatter.get);
  // The clearing happens in an effect, one render late: an undefined input answers undefined at once.
  return input ? latest : undefined;
}
