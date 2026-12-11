# CH-F25 -- No comma after a title ending in ? or ! before the page in a short note (T752) -- b5-ch21 (Sonnet)
Status: CLAIMED (in review). Nothing here is VERIFIED.

## What changed
- `src/research/chicago/lead.ts` (`leadParts`, short mode): a quoted title ending in "?" or "!" no longer gets a comma before a locator ("Why Reeds?” 3."); an italic (book) title ending in "?" or "!" gets a space instead of ", " before the locator ("What Matters? 3."). Every other title keeps its comma.
- `src/research/chicago/journal.fixtures.test.ts`: the F25 short-note skip (`skipShort` and its comment) is removed; every fixture compares full, short and bibliography exactly.
- `src/research/citations.test.ts`: the pinned case "Did It Work?,” p. 12." is now "Did It Work?” p. 12.". No other test under src or tests pins "?,”" or "!,”" (searched).

## Fail-first
Skip removed, product code unchanged, `npm test -- src/research/chicago/journal.fixtures.test.ts`:
```
× F25 locator "3"
-   "short": "Adair, “Why Reeds?” 3.",
+   "short": "Adair, “Why Reeds?,” 3.",
Tests  1 failed | 11 passed (12)
```

## Checks
- TSC (`npx tsc -b`): no error.
- UNIT(journal.fixtures + citations.test.ts): pass, F25 short compared (not skipped).
- UNIT(src/research), machine load average ~700: only timing failures (5 s / 15 s limits: PDF worker, 300-page compare, 15 s format, endnote flood, apaEngine title sort, lookup CH-17 once). lookup.test.ts and apaEngine.test.ts re-run alone: apaEngine passes; lookup passes or times out only at 5 s under load (none touch lead.ts).
- GUARDS (nativeControls, testEvidence, productName): 3 files, 33 passed.
- Chicago snapshot test not run as pass/fail (Wave 1).

## Chicago output lines
- Short note, quoted title ending "?" or "!", with a locator: before `Smith, “Did It Work?,” p. 12.` / `Adair, “Why Reeds?,” 3.`; after `Smith, “Did It Work?” p. 12.` / `Adair, “Why Reeds?” 3.`
- Short note, italic book title ending "?" or "!", with a locator: before `Yu, *What Matters?*, 3.` style (comma); after `Yu, *What Matters?* 3.` (no comma). No existing test or snapshot line holds this.
- chicagoUnchanged snapshot: no stored line holds "?,”" or "!,”" (searched), so this card adds no snapshot difference.

## Mac-only check
None (pure text). Hand-test: cite a journal article titled "Why Reeds?" with a page; the short note reads Adair, "Why Reeds?" 3.

## Document lines
None.
