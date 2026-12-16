# FX-2 -- A Typst failure says why (w1-sonnet-a, T823)

## What changed
- `src/export/typst/index.ts`: `failure` now builds `TYPST_FAILED` / `TYPST_NO_FONTS` + ` (<code>: <detail>)`. Detail = text after the first `|` of a string reason, or `Error.message`; cut to 160 characters with "…". `cause` and `console.error` kept. No detail (no `|`, empty after it, non-Error non-string) = the bare sentence. Code for a string = the part before `|`; for an Error or empty code it is `error`. Header comment updated.
- `src/export/typst/index.test.ts`: new case h; cases b, c, d, e rewritten (comment names ledger FX-b as superseding the old "one fixed sentence" cases).
- grep of `TYPST_FAILED` and "could not make this PDF" in src and tests: only these two files. No other pin.

## Fail-first (before the change to index.ts, `npm test -- src/export/typst/index.test.ts`)
`Tests  4 failed | 5 passed (9)`; case h: `expected 'The new PDF engine could not make thi…' to contain '(compile: boom at template line 4)'`.

## Checks
- TSC: `tsc exit 0`, no output.
- UNIT: `Test Files 1 passed (1) / Tests 9 passed (9)` (8 before: one new case, h).
- PINNED: `chicagoUnchanged.test.ts` Tests 12 passed (12); `git status --short src/export/__snapshots__` empty.
- GUARDS: Test Files 3 passed, Tests 33 passed.
- SHOTS: n/a.

## Card / code differences
- A string reason with no `|` (e.g. "no separator at all") gives the bare sentence (card silent on it; engine always sends `code|detail`).

## Mac-only check
Hand-test line 2: force a Typst failure in the built app and read the notice: sentence plus "(compile: ...)".

## Document lines
`docs/limitations.md` (replaces "the engine's own message goes to the developer console only"): "If it fails the notice says which part failed and the engine's first words about it, in brackets after the sentence."
