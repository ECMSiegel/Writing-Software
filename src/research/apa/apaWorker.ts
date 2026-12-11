import { formatApa } from "./apaEngine";
import type { ApaFormatted, ApaInput } from "./types";

/** The module worker the runner starts: a message `{ input }` is answered with the formatted paper (its `key` says which request). */
// Worker entry only: a page that imports this file by mistake (it has a document) registers nothing.
const workerScope = globalThis as unknown as {
  document?: unknown;
  addEventListener?: (type: "message", listener: (event: MessageEvent<{ input: ApaInput }>) => void) => void;
  postMessage?: (message: ApaFormatted) => void;
};
if (typeof workerScope.document === "undefined" && workerScope.addEventListener && workerScope.postMessage) {
  workerScope.addEventListener("message", (event) => workerScope.postMessage!(formatApa(event.data.input)));
}
