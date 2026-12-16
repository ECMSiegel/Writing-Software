# RS-9 -- Where the card sits and where the citation went (T962)
Worker: w1d-opus-t (Opus). State: CLAIMED (Chromium only).

## What changed
- `src/research/CitationCard.tsx`:
  - New optional prop `placeOf(footnoteId) => string | undefined`.
  - In the cited stage, the visible status (`role="status"`) reads `Inserted in <section title>.` when `placeOf` gives a title (RS-D16). It shows nothing otherwise.
  - Lookup progress and errors still come first.
  - This also covers the "Inserted in <section>." line RS-8 left out (coordinator ruling 1).
- `src/app/CitationCardFloat.tsx`: passes `placeOf={(id) => footnoteLocations(project).get(id)?.title}`.
  - **Decision 9 (card says / code says):** the card says to pass the prop from `App.tsx` through `CitationCardFloat`. But `CitationCardFloat` already receives `project`, so it builds `placeOf` itself and **`App.tsx` is not touched**. That meets the card's RATCHET condition ("App count does not rise") with no App line at all. `footnoteLocations` is cached per project object.
- **Position (step 4): not done.** The owner is away, so I took the card's default: steps 1 to 3 and 5 only, and the card keeps "top at the measured top".
  - In the 1440 x 900 picture, the card's top sits right against the formatting bar's bottom rule.
  - The proposed change: the layout effect in `App.tsx` that sets the card's `top` would add `FLOAT_GAP`, and `--card-max-height` would subtract a second `FLOAT_GAP`.
  - The design-system sentence for it would be: "The citation card's top sits one FLOAT_GAP (16 px) under the formatting bar." **For the owner** (Unknowns 2, hand-test 13).
- `tests/rs-card-place.spec.ts` (new), 4 cases:
  - `after Cite here the card says which section the citation went into`
  - `lookup, form and confirmation keep the card's top-left corner`: step 6. It also records the gap under the formatting bar as an annotation and does not assert it.
  - `pictures: the card after Cite here (light)` and `(dark)`
  - The test checking the card's top against `FLOAT_GAP` under the formatting bar (step 1's second half) is left out, because the default keeps the position.

## Fail-first
Tree after RS-8, product untouched. Log `node_modules/.cache/personal-word-beta/v7/RS-9-logs/failfirst.log`: **2 failed**.
```
    Expected: "Inserted in Opening."
    Received: ""
    Error: preview top   Received: 6.96
```
- The corner failure was the test's own timing: the card was measured during its entrance slide-in. The spec now waits for the card's animations to finish, and with that wait the corner check passes on both the old and the new code. Only the "Inserted in" case is a true fail-first.

## Checks (`plancheck.py --checks RS-9`)
1. TSC `npx tsc -b`: clean.
2. RATCHET + GUARDS (`npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/fileSize.test.ts`): `Tests 35 passed (35)`. `App.tsx` is unchanged.
3. Spec type-check (the brief's line) on `tests/rs-card-place.spec.ts`: no output, exit 0.
4. E2E `tests/rs-card-place.spec.ts tests/floating.spec.ts tests/ap-citation-card.spec.ts tests/rs-card-look.spec.ts tests/fp-note-peek.spec.ts`. The last two were added for step 5 (NotePeek's `.citation-card-float` check) and for RS-8's card tests. Log `RS-9-logs/e2e-2.log`:
```
  79 passed (3.3m)
test-slot: 22:20:00 slot 2 released (RS-9) status=0
```
   0 failed and 0 skipped.
   - `e2e-1.log` (without `fp-note-peek`): 65 passed, 1 failed. The failure was `floating.spec.ts:947` "keyboard only: manual entry, Cite here, Add another, Escape returns focus", at line 970: the focus check in the preview stage, before Cite here.
   - Re-run alone: `floating-alone.log` 4 of 5; `floating-with-placeOf.log` 10 of 10; `floating-without-placeOf.log` (my line taken out for that run, then put back) 10 of 10.
   - That makes 2 failures in 25 runs with my line, and 0 in 10 without it. The focus it checks comes before the cited stage, which is the only place my code shows anything. I read it as a timing flake, not caused by this card. **For the coordinator:** a reviewer may want more repeats.

## Pictures (SHOTS)
Folder `node_modules/.cache/personal-word-beta/v7/RS-9/rs-card-place-pictures-the-card-after-Cite-here-<scheme>-/`. 4 files: `card-cited-2560x1415-<scheme>.png` and `card-cited-1440x900-<scheme>.png`, light and dark.
- I looked at `card-cited-1440x900-dark`. "Inserted in Opening." sits above Add another / Done, and the heading reads "Edit citation". The card's top meets the formatting bar's rule (see Position).
- The other 3 were not looked at.

## Mac-only check
- With Floating on, Cite here in the card: the line above Add another reads "Inserted in <the section's name>."

## Document lines
- "Citation card: after Cite here the card says which section the citation went into."

## Repair (after w1d-rev-n's rejection)
1. `src/research/CitationCard.tsx`: the "Inserted in" line showed whenever the card was in the cited stage, including when it opened on an **existing** citation (a marker click), where nothing was inserted.
   - New state `insertedId`, set in `citeHere` to the footnote that Cite here just inserted.
   - It is cleared in `addAnother`, and in the `footnoteId` effect when the card opens on a different footnote. The effect keeps it when the id is the same one, in case the app echoes back the footnote just inserted.
   - `place` is now worked out only when `citedId === insertedId`.
2. `tests/rs-card-place.spec.ts`: new case `opening the card on an existing citation says nothing about inserting`. It cites A, uses Add another, cites B (the status reads "Inserted in ..."), then:
   - clicks marker A while the card is open: cited stage on Coastal Methods, status empty;
   - closes the card and clicks marker B: cited stage, status empty.
   - Fail-first on the tree before the repair, log `RS-9-logs/repair-failfirst.log`:
```
  ✘  1 tests/rs-card-place.spec.ts:52:1 › opening the card on an existing citation says nothing about inserting
    Expected: ""
    Received: "Inserted in Opening."
    > 74 |   await expect(status).toHaveText("");
  1 failed
```
3. Checks:
   - TSC: clean.
   - RATCHET + GUARDS: `Tests 35 passed (35)`.
   - Spec type-check: clean.
   - E2E, same five specs, log `RS-9-logs/e2e-3-repair.log`:
```
  80 passed (3.3m)
test-slot: 22:29:56 slot 2 released (RS-9) status=0
```
   - Pictures:
     - The regenerated `floating-citation-card-scr-*/card-footnote-plain-light.png` (card opened by clicking an existing marker) shows **no status text**. Only the empty one-line band above Add another / Done remains, the RS-8 owner item.
     - The `card-cited-*` pictures from `rs-card-place` were regenerated in the same run and are not re-viewed. The cited stage is unchanged by this repair.
