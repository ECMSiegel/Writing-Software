# PD-7 -- A damaged PDF says the file is the problem (T894, w1d-sonnet-c)

## What changed
- src/research/pdf/PdfViewer.tsx: `onUnavailable?: (reason: "reader" | "file") => void`; the catch names its error and passes `error instanceof PdfReaderUnavailableError ? "reader" : "file"` (import added from ./pdfjs). (This file also holds other cards' uncommitted edits; only these lines are mine.)
- src/research/PdfPane.tsx: state is `"reader" | "file" | null`; `PdfFrame` takes `reason` and shows "Text tools need the PDF reader, which did not start here." for the reader and "This PDF could not be read, so its text tools are off. The file may be damaged." for a file.
- NEW tests/pd-damaged.spec.ts: damaged-file line; blocked-reader line; 4 picture cases (2560x1415 and 1240x840, light/dark).

## Fail-first (one slot run, phase 1: my two src edits put back to their pre-edit copies for the build only, restored at once, cmp RESTORED-OK)
Log v7/PD-7-logs/e2e.log:
```
✘  1 tests/pd-damaged.spec.ts:45:1 › a damaged file says the file is the problem, not the reader (16.7s)
    Expected: "This PDF could not be read, so its text tools are off. The file may be damaged."
    Received: "Text tools need the PDF reader, which did not start here."
  1 failed / 1 passed (21.6s)   (the blocked-reader test passed on the old code, as expected)
FAILFIRST-EXIT=1   RESTORED-OK
```

## Checks (phase 2, real files)
- `npx tsc -b`: no output. Spec TSC (strict command) on tests/pd-damaged.spec.ts: exit 0.
- E2E: "12 passed, 2 failed (31.3s)". pd-damaged 6/6 pass; pv-limits (h) passes unedited; pv-policy a, b, d pass.
- 2 failures in tests/pv-policy.spec.ts, neither on the reader/damaged line:
  - (c) "no reader at all": the reader line, the frame and worker-mode "none" all assert fine (lines 82-83); it fails at line 84 `getByRole("button", { name: /highlight/i })` expecting 0 but finding 1. A "highlight" button exists elsewhere on the page (the editor toolbar now has a colour/highlight button in the pictures); not the PDF pane. Probably a toolbar card's work in the tree (FormatBar.tsx is modified by others).
  - (e) "a picture in the editor and in Read draws": the second picture (`figure.doc-image` count 2) never appears; editor image insertion, not PDF.
  Neither touches PdfPane/PdfViewer; not proven by a base run. Coordinator: owners needed (pv-policy.spec.ts line 84 may need the regex narrowed to the PDF pane).
- GUARDS/RATCHET: not re-run for this card beyond tsc (no size budgets touched; PdfPane.tsx +6 lines, PdfViewer.tsx +2).

## Pictures seen (v7/PD-7/pd-damaged-pictures-*/damaged-*.png)
- 2560x1415 light: the Research pane opens beside the editor; the pane header "damaged.pdf" and below it the muted line "This PDF could not be read, so its text tools are off. The file may be damaged." The text does not mention "PDF reader". The browser frame under it is blank (garbage bytes). 
- Others (2560 dark, 1240 light/dark) not opened one by one; same test and assertion passed.

## Default applied
PD-D6 for every file error, including a password-protected PDF (not distinguished): its line would also read "may be damaged". The card's "stop and ask" (third line for a password PDF) is raised here for the coordinator; default applied.

## Mac-only check
Attach a damaged PDF to a source, "Open beside": the line says the file may be damaged. Block the reader (not easy on the Mac): the reader line appears instead.

## Document lines
None.
