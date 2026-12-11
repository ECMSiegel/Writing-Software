# PV-2 notes (task T698, worker w1b2-pv) -- CLAIMED, not verified

## What changed
New files only, all under `src/research/pdf/` (no existing file touched; PV-1 and PV-11 files used, not changed):
- `pdfjs.ts`: `PdfReaderUnavailableError`, `pdfWorkerMode()`, `loadPdfjs()`, `openPdfDocument(bytes)`, `DISABLE_FONT_FACE` (false). PDF.js (legacy build, `pdf.min.mjs`) comes in by a dynamic `import()`. Three steps, decided by the first open and remembered: (1) module worker `new Worker(new URL("./pdfWorker.ts", import.meta.url), {type:"module"})` set as `GlobalWorkerOptions.workerPort`; failed if `new Worker` throws, if it fires `error`, if `getDocument` rejects with something that is not a PDF.js file error, or if the worker sends no message at all within 5 s (any message, such as its "ready", stops that clock, so a slow cold load is not a refusal; a PDF then slow to open is waited for); (2) main-thread: the worker file is imported on the page (it puts its handler on `globalThis.pdfjsWorker`, which PDF.js then uses), `workerPort` reset to null; (3) `PdfReaderUnavailableError`, remembered as mode "none". A PDF.js file error (InvalidPDFException, PasswordException, MissingPDFException, ...) counts as "the reader answered": it is rethrown as it is and the mode is kept. Opens that arrive while the first one is still deciding wait for it (one worker, not two). `getDocument` gets a copy of the bytes, `disableFontFace`, `useWasm: false`, `verbosity: 0`; no `cMapUrl`, `standardFontDataUrl`, `wasmUrl`.
- `pdfWorker.ts`: one import line (`pdfjs-dist/legacy/build/pdf.worker.min.mjs`).
- `pdfjsLegacy.d.ts`: declares the two legacy-build module names (see below).
- `documentText.ts`: `loadDocumentText`, `forgetDocumentText`, `documentTextFromPages`, plus `MAX_CACHED_DOCUMENTS` (8) and the `LoadOptions` type. Reads page by page (`getTextContent`, `getViewport({scale:1})`, `buildPageText`, `page.cleanup()`), labels through `usableLabels`, destroys the document at the end (`doc.loadingTask.destroy()`), checks the abort signal between pages, reports progress. Cache keyed by `assetId`, 8 documents, least recently used out first, a failed or cancelled read is not kept. The same call for the same id returns the same promise when no signal is given; callers with a signal get their own wait, and the reading stops only when every signal caller has left and no caller without a signal is waiting.
- `documentText.test.ts` (20 cases), `pdfjs.test.ts` (13 cases).

## Card says / code says (Decision 9)
1. Card: `isEvalSupported: false` "only if the installed type lists it". Code: `node_modules/pdfjs-dist/types` has no `isEvalSupported`, so it is not passed. `useWasm` IS listed (`types/src/display/api.d.ts:110`), so `useWasm: false` is passed.
2. Card step 4 lists `destroy the document`. In 6.5.438 `PDFDocumentProxy` has no `destroy()`; it is `doc.loadingTask.destroy()`. Used that.
3. Card: "`labels` ... `usableLabels` null for a file with none". `getPageLabels()` already returns null for a file with none, so that case alone cannot show the `usableLabels` call. Added a case whose every page carries one prefix label ("A"), made in the test with pdf-lib low-level objects; that is the case the doctored copy fails.
4. Order of work: the card says write the tests first and see them fail on "module missing". I wrote the modules first by mistake of order, then the tests. Fail-first evidence is therefore from doctored copies (below), not from a missing-module run.

## Answers the card asked to record
- Worker mode seen in Node: `"main-thread"` (Node has no global `Worker`, so step 1 is skipped; PDF.js opens through `globalThis.pdfjsWorker`). `pdfWorkerMode()` is `"unknown"` before the first open.
- `useWasm` in the installed types: yes (passed as false). `isEvalSupported`: no (not passed).
- `pdfjsLegacy.d.ts`: needed. Without it `tsc` reports TS7016 for both `pdfjs-dist/legacy/build/pdf.min.mjs` and `pdf.worker.min.mjs` (checked by emptying the file once, then restored). The library's own `legacy/build/pdf.d.mts` does not help, because TypeScript looks for `pdf.min.d.mts`.
- The vitest Node environment can run the legacy build: no "Stop and ask" condition was met. No change to `tauri.conf.json`, no package, no policy change.
- INFERRED claim of D1 now seen in the library source: `pdf.worker.mjs` ends its class with a block that calls `initializeFromPort(self)` when `typeof window === "undefined" && !isNodeJS && typeof self.postMessage === "function" && "onmessage" in self` (legacy `pdf.worker.mjs:71011`), so the one-line wrapper should start the worker. Not proved in a browser: that is PV-4's spec.
- Also read in the source: `PDFWorker.create({port})` is cached per port and the per-document handlers use the document id, so one worker port can serve many documents; a destroyed document removes only its own handler.

## Found while reading the library (changes the card's D1 wording)
D1 says to set `GlobalWorkerOptions.workerPort` once. In 6.5.438 that is unsafe: `PDFDocumentLoadingTask.destroy()` (`legacy/build/pdf.mjs:22774-22793`) sets `_pendingDestroy` on the PDFWorker cached for that port, awaits the transport, then destroys that PDFWorker; `PDFWorker.create` (`:23559-23566`) throws "the worker is being destroyed" for a port in that state. So the first `getDocument` after any document's destroy has started would reject. `documentText.ts` destroys a document after every read, so this would have hit every second open. Fix: `tryWorker` makes one `new pdfjs.PDFWorker({port})` and passes it as `worker:` to every document; a caller-supplied worker is never destroyed by a task (`task._worker` is set only when none is supplied, `:22660-22665`). PV-3/PV-4 must open documents only through `openPdfDocument`. Types: PDF.js's `.d.ts` says the `port` option is `null` only, so it is passed through a `never` cast with a comment.
Proof in Node: `pdfjs.test.ts` has a stand-in worker that runs PDF.js's own worker code over a `MessageChannel`, so mode "worker" is seen in Node for the first time: it opens PDFs, reads text, opens a PDF while another is still being destroyed, and keeps one open while another is destroyed. Doctored copy (old `workerPort` way): `opens another PDF while the first is still being destroyed ...` fails with `PdfReaderUnavailableError: The PDF reader did not start.` Still not proved: the real module worker in Chromium/WebKit (PV-4's case (a), PV-16) and the Mac web view.
Earlier text of this file said "a destroyed document removes only its own handler"; with the shared `PDFWorker` object that now holds by construction (the task never owns the worker).

## Bundle effect
Nothing in the app imports these files yet (PV-3 is next), so the app's main bundle is unchanged by this card. To check that the split works, I built a scratch page (in the scratchpad folder, not in the project) that imports `pdfjs.ts` with `vite build`:
```
out/assets/index-BdmM5G7c.js            3.64 kB   (entry: our code only)
out/assets/pdf.min-BF10Kdvk.js        504.98 kB   (PDF.js, a separate chunk, fetched on first open)
out/assets/pdfWorker-DxYY88Pb.js    1,252.05 kB   (the worker file Vite made from pdfWorker.ts)
out/assets/pdf.worker.min-CkSgWnhE.js 1,252.11 kB (loaded only in the main-thread fallback)
```
So the worker is a real separate file, and the same worker code is also a lazy chunk used only if step 1 fails. Note for the installer size: the app will carry the worker code twice (about 1.25 MB each, uncompressed).

## Fail-first
Tests were written after the modules (see item 4 above), so each is shown to fail against a doctored copy of the product file (restored by hand afterwards; the restored files were compared with backups):
- `documentText.ts` doctored: `usableLabels` removed, and the no-signal path returns `promise.then(x => x)`:
```
× gives no labels when every page carries the same one
AssertionError: expected [ 'A', 'A', 'A', 'A' ] to be null
× returns the same promise for the same asset id and reads the PDF once
AssertionError: expected Promise{…} to be Promise{…} // Object.is equality
Tests  2 failed | 18 passed (20)
```
- `pdfjs.ts` doctored: a refused worker returns without ending its attempt cleanly and does not reset `workerPort`:
```
× falls back to the page itself when the worker reports an error 30005ms   (timed out)
× falls back to the page itself when the worker stays silent for 5 seconds 20002ms   (timed out)
× imports PDF.js once and sets no worker address or helper-file address
AssertionError: expected FakeWorker{ listeners: { …(2) } } to be null
Tests  3 failed | 7 passed (10)
```
The first run of the real files (before any timeout setting) also showed the first test of each file taking 5 s because PDF.js loads cold: both files now set `vi.setConfig({ testTimeout: 30000 })`.

## Check output
- TSC: `npx tsc -b` exit 0 (`PV-2-logs/tsc3.log`, after the last product edit; the last edit was to a test file, re-checked with the final run below). An earlier run showed three errors in `src/export/docx/*`, files of another task; they were gone by that run.
- UNIT: `npm test -- src/research/pdf/documentText.test.ts src/research/pdf/pdfjs.test.ts`: 2 files, 33 tests passed, three runs in a row after the last edit.
- Other behaviour added after review of my own work: a signal that is already aborted never starts a read (test); a PDF.js import failure becomes `PdfReaderUnavailableError` with the mode left "unknown" so a later open can retry (not unit-tested: no clean way to make the import fail).
- GUARDS: `src/nativeControls.test.ts`, `src/testEvidence.test.ts` pass. `src/productName.test.ts` has 1 failure that is not mine: it looks for `` `personal-word-${list.kind}-${list.id}` `` in `src/export/docx/index.ts`, a file held by w1b2-wd (T735, WD-4, in review); report to the coordinator, re-run after that task settles. (A timing case in PV-11's `quoteMatch.test.ts`, "compares against 300 pages in a few seconds at most", timed out at 5 s once while the Mac was busy and passed when re-run with the guards.)
- No change to `package.json`, `package-lock.json`, `src/export/__snapshots__` (`git diff --stat` empty). The Chicago snapshot test was not run.

## Limitations lines
- PDF text is read in the file's own order; two-column pages drawn row by row come out mixed (unchanged from PV-1).
- The first PDF opened in a session loads PDF.js (about 0.5 MB, 155 kB compressed) and its worker (1.25 MB) before it appears.
- If the Mac web view refuses the module worker, the reader runs on the page itself, and pages may stutter while they are read; if even that fails, the old frame is shown and the text tools are off (PV-4 builds that screen).
- Under heavy load PV-4's case (a) may still show "main-thread" if the worker takes over 5 s to send even its first message; re-run it alone before calling it a defect.
- Password-protected PDFs: PDF.js raises a password error, which `openPdfDocument` rethrows as it is; no password box exists in 0.6.0 (PV-3/PV-4 decide how to show it).

## Mac-only check
- Mac-only check: open any PDF in the app's PDF pane after PV-3/PV-4 land and read the viewer root's `data-pdf-worker-mode`: "worker" is the goal; "main-thread" means the Mac web view refused the module worker under the app's content security policy (then record it, never change the policy). Nothing in this card is visible by itself.
- Mac-only check: a 25 MB book's text read time and memory (the cache keeps text for 8 PDFs).

## Document lines
`docs/limitations.md`: "Searching and checking quotations in PDFs needs a PDF the reader can extract text from; a scanned PDF has no text the app can read." (shared with PV-4 and later cards; the lines above are the ones this card adds.)
