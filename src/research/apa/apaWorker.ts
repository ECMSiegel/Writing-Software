import { formatApa } from "./apaEngine";
import type { ApaInput } from "./types";

/** The module worker the runner starts: a message `{ input }` is answered with the formatted paper (its `key` says which request). */
self.addEventListener("message", (event: MessageEvent<{ input: ApaInput }>) => self.postMessage(formatApa(event.data.input)));
