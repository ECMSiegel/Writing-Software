# RS-8 -- Citation card: buttons, Source type colour, full-width fields, quieter status (T961)
Worker: w1d-opus-t (Opus). State: CLAIMED (Chromium only).

## What changed
- `src/research/citation-card.css`
  - The card's link-button rule is now `.citation-card button:not(.icon-button):not(.dropdown-button):not(.primary)` (step 2). The Source type value keeps the dropdown's text colour, and Look up and Cite here keep the shared `.primary` fill.
  - `.citation-card button.citation-card-primary { font-weight: 600 }` is deleted (step 3: no longer needed).
  - **Not named by the card (Decision 9):** `.citation-card button:disabled` became `.citation-card button:disabled:not(.primary)`. Without this, a disabled Look up (empty address box) drew muted grey text on the accent fill. Now it dims with the shared disabled opacity, like every other disabled `primary` (the Save buttons in dialogs). This is a colour-only selector, not a spacing change.
  - Count stays 14. BUDGET passes.
- `src/research/CitationCard.tsx`
  - Look up and Cite here take `className="primary"` (RS-D14). `citation-card-primary` is gone.
  - The visible status `p` (`role="status"`, `.citation-card-status`) now sits first in the foot, above the actions, and shows only `lookup.status.text`: lookup progress and errors (RS-D16).
  - The `say()` texts go to `<p className="visually-hidden" aria-live="polite">`. These are "Enter the details, then choose Cite here", "Citation inserted. Add a page number if needed.", "Ready for another citation" and "Editing citation".
  - The heading (and so the dialog's name) is "Edit citation" in the cited stage and "Add a citation" otherwise (RS-D15).
- `src/research/SourceForm.tsx`, card variant only (step 4):
  - Book Year is `wide` in the card.
  - The journal's Year is a single `wide` field in the card. The full form keeps RS-5's Year and Article number group.
  - ISBN is `wide`.
  - The container, publisher and year cells for the other kinds are `wide`.
- `tests/rs-card-look.spec.ts` is new. It has 11 cases:
  - `the card's buttons, Source type colour, field widths, status place and heading`
  - `scene Citation card: at 1440 x 600 the preview and Cite here are read and reached together`
  - 9 picture cases, `pictures: <w> x <h>, <scheme>, <palette>`
  - Colours are compared with probes of `var(--text)` and `var(--accent)` inside the card.

## Specs found (registered with `files add` before editing)
- `tests/sb-bottom-rules.spec.ts` and `tests/sb-panel-heading.spec.ts` find the card as `getByRole("dialog", { name: "Add a citation" })` and then press Done after Cite here. After Cite here the card is now named "Edit citation", so the query is `{ name: /^(Add a|Edit) citation$/ }`, with a one-line comment (step 6).
- `tests/ap-citation-card.spec.ts` and `tests/floating.spec.ts` (on the card): grep for `Citation inserted`, `Enter the details` and `Add a citation` found nothing in them, so they are not edited. Both pass.

## Card says / code says (Decision 9)
- RS-D16 says that after Cite here the visible status reads "Inserted in <section>.". The card has no section name: `CitationCard`'s props carry none, and its caller is in the App chain, which is not on this card's Files line. **Taken:** after Cite here the visible status is empty. The heading reads "Edit citation" and focus moves to Page. "Citation inserted. Add a page number if needed." is still announced, through the hidden live region. Adding "Inserted in <section>." needs a `sectionTitle` prop passed from the App chain. That is a later card's or the owner's call.
- The disabled-primary selector above.

## Fail-first
Run on the tree after RS-6 with the product untouched. Log `node_modules/.cache/personal-word-beta/v7/RS-8-logs/failfirst.log`:
```
  ✘   1 ... the card's buttons, Source type colour, field widths, status place and heading
RS-8 short window: card 112-552, body 298 px tall, preview 415-435, Cite here 456-483
  ✓   2 ... scene Citation card ... (a guard; passes on both trees)
  ✘ 3-11 pictures (no "Edit citation" dialog after Cite here)
    Error: Look up has a filled background         Expected "rgb(0, 105, 217)"  Received "rgba(0, 0, 0, 0)"
    Error: Source type value is the text colour    Expected "rgb(36, 36, 40)"   Received "rgb(0, 105, 217)"
    Error: Year as wide as Title                   Received 169
    Error: ISBN as wide as Title                   Received 169
    Error: Cite here has a filled background       Received "rgba(0, 0, 0, 0)"
    Error: the status line is above the action buttons  Expected <= 745.16  Received 796.89
    Error: no step-by-step text in the visible status   Received "Enter the details, then choose Cite here"
    Error: getByRole('dialog', { name: 'Edit citation' }) not found
```

## Checks (`plancheck.py --checks RS-8`)
1. TSC `npx tsc -b`: no output, exit 0.
2. BUDGET and 3. GUARDS, run together: `Tests 36 passed (36)`. `citation-card.css` stays at 14.
4. E2E `tests/rs-card-look.spec.ts tests/ap-citation-card.spec.ts tests/floating.spec.ts tests/ap-cite-inline.spec.ts`, plus the two specs found. Log `RS-8-logs/e2e-1.log`:
```
RS-8 short window: card 112-552, body 283 px tall, preview 400-420, Cite here 463-504
  77 passed (3.7m)
test-slot: 21:24:48 slot 1 released (RS-8) status=0
```
   0 skipped and 0 failed. `BASELINE.md`: ap-citation-card 4, ap-cite-inline 5, floating 42, none skipped. The 11 new cases ran and passed.
5. Spec type-check (the brief's line) on `tests/rs-card-look.spec.ts tests/sb-bottom-rules.spec.ts tests/sb-panel-heading.spec.ts`: no output, exit 0.

## Pictures (SHOTS)
Folder `node_modules/.cache/personal-word-beta/v7/RS-8/rs-card-look-pictures-<w>-x-<h>-<scheme>-<palette>/`.
- Starting state: Floating on, Page view, "Evidence here." typed, and the Research heading clicked (which opens the card).
- `new-...` is the card as it opens.
- `preview-...` is after Enter manually with Authors, Title, Year and ISBN filled, the body scrolled to its end.
- `cited-...` is after Cite here.
- Sizes: 2560 x 1415, 1440 x 900 and 1440 x 600, in light Plain, dark Plain and light Color. 27 files.
- Question: "Can I read the citation preview and reach the next action together?"
- Looked at by me:
  - `preview-1440x900-light-Plain`: the Source type value "Book" is in the text colour; Year and ISBN are full width; the Note and Bibliography previews sit just above the foot, with a filled "Cite here" and the "Start over" link below them. Both can be read and reached together.
  - `new-1440x600-dark-Plain`: a disabled Look up is a dimmed fill with faint text, the same as other disabled filled buttons. The empty status line keeps one line above the buttons.
  - The other 25 were not looked at.

## For the owner
- "Inserted in <section>." is not shown (see Decision 9 above). It needs the section name passed in from the App chain.
- A disabled Look up is a dimmed fill (the shared disabled opacity), not grey text. Hand-test line 13 asks about the card's filled buttons next to the panel's own Look up (RS-D14: they are not merged).
- The visible status line keeps its one-line `min-height` above the buttons even when empty, so the buttons do not jump when a lookup message appears.

## Mac-only check
- In the Mac app with Floating on:
  - Click the Research heading: the card's Look up is a filled blue button.
  - Choose Enter manually: Source type reads in the normal text colour, and Year and ISBN span the card.
  - Choose Cite here (filled): the card's title becomes "Edit citation", and no "Enter the details" text shows.
  - With VoiceOver on, "Citation inserted. Add a page number if needed." is read out.

## Document lines
- design-system, "The citation card is the one floating thing with a surface": "Look up and Cite here use the shared filled `primary` look; the status line sits above the buttons and shows only lookup progress and errors; the step-by-step texts are announced, not shown. The card is titled 'Edit citation' once a citation is made or opened, 'Add a citation' otherwise."

## Repair (w1d-opus-t, after w1d-rev-m's rejection, plus the layout-invariants T7 finding)
1. **Disabled link colour.** The link rule `.citation-card button:not(.icon-button):not(.dropdown-button):not(.primary)` is (0,4,1). It outranked the disabled rule `.citation-card button:disabled:not(.primary)` (0,3,1), so a disabled link (Enter manually while a lookup runs) drew the accent.
   - The disabled rule is now `.citation-card button:not(.icon-button):not(.dropdown-button):not(.primary):disabled, .citation-card .dropdown-button:disabled { color: var(--muted) }`.
   - The second selector keeps a disabled Source type menu muted, as the old `button:disabled` rule did.
   - No spacing was added; `citation-card.css` stays at 14.
   - New case in `tests/rs-card-look.spec.ts`: `a disabled link button in the card is muted, not the accent (repair)`. It sets `disabled` on Enter manually and compares its colour with a `var(--muted)` probe.
2. **`tests/layout-invariants.spec.ts` T7 "citation card text starts at one edge"** (registered with `files add`). The first action button is now Look up, a padded filled `primary`, so its text ink sat 16 px in: `left ink edges 1241, 1241, 1257, 1241`.
   - The invariant changes, not the product: the shared ink edge is checked on the title, the first label and the "Open full research panel" link, and a new line checks that Look up's **fill** (its box) starts at that edge, within 1 px.
   - "Enter manually" is not in the list: it sits to the right of Look up on the same line.
   - Reason: a filled button's text is inset by its padding by design (RS-D14). Its fill is what lines up.

### Fail-first (repair)
Log `node_modules/.cache/personal-word-beta/v7/RS-8-logs/repair-failfirst.log`, on the tree before the repair:
```
  ✘  1 rs-card-look.spec.ts:93:1 › a disabled link button in the card is muted, not the accent (repair)
  ✘  2 layout-invariants.spec.ts:725:3 › ... T7: citation card text starts at one edge ...
    Error: left ink edges 1241.0, 1241.0, 1257.0, 1241.0   Received: 16
    Expected: "rgb(108, 108, 116)"   Received: "rgb(0, 105, 217)"
  2 failed
```

### Checks after the repair
- TSC `npx tsc -b`: clean.
- BUDGET and GUARDS, run together: `Tests 36 passed (36)`.
- Spec type-check (the brief's line) on `tests/rs-card-look.spec.ts tests/layout-invariants.spec.ts`: no error in my lines. Two TS7034/TS7005 errors at `tests/layout-invariants.spec.ts:139,142` (`inks`) are older than this card and outside my edit.
- E2E, log `RS-8-logs/e2e-2-repair.log`: `tests/rs-card-look.spec.ts tests/ap-citation-card.spec.ts tests/floating.spec.ts tests/ap-cite-inline.spec.ts tests/sb-bottom-rules.spec.ts tests/sb-panel-heading.spec.ts tests/layout-invariants.spec.ts`.
```
  1 failed   (layout-invariants T7: my first rewrite kept "Enter manually" in the shared-edge list; it sits right of Look up -- 1334.7)
  6 skipped
  124 passed (4.2m)
```
- E2E after removing that item, log `RS-8-logs/e2e-3-repair.log`: `tests/layout-invariants.spec.ts tests/rs-card-look.spec.ts`.
```
  6 skipped
  59 passed (1.7m)
test-slot: 21:51:27 slot 2 released (RS-8) status=0
```
  The 6 skipped are layout-invariants' "T8 screenshots", as `BASELINE.md` lists. Every other spec in the list passed in run 2 (floating 42+, ap-citation-card, ap-cite-inline, sb-bottom-rules, sb-panel-heading).
- For the owner (from the review, not changed): the empty status line keeps a one-line band above the buttons in every stage (about 40 px above Add another / Done in the cited stage).
