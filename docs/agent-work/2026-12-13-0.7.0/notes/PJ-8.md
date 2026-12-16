# PJ-8 -- The peek's opening skips the title page (CLAIMED)
Worker w1-sonnet-c. Task T903.

## What changed
- src/native/peek.ts: `isPlaceholderPage(text, title)`; `peekFromProject` takes the opening from the first section it is false for (else "").
- src-tauri/src/peek.rs: `is_placeholder_page`; `peek_from` takes the opening from the first section it is false for; clip stays 1,200 chars.
- Tests: src/library/peek.test.ts (3 cases: skip title page; only title page gives ""; "[Draft] A real line." kept) and peek.rs (3 cases: opening_skips_a_title_page_and_uses_the_next_section, opening_is_empty_when_only_a_title_page_exists, opening_keeps_a_first_section_with_a_bracket_among_words).

## Fail-first
- Vitest (before code): `Tests 2 failed | 4 passed (6)` ((a) and (b) failed).
- Cargo (before code, log PJ-8-logs/failfirst.log): `277 passed; 2 failed` -- opening_skips_... left "Essay\n[Your name]..." right "The real opening."; opening_is_empty_... left the title page, right "".

## Checks
- TSC `npx tsc -b`: no output. UNIT peek.test.ts: `Tests 6 passed (6)`. GUARDS: 33 passed. RATCHET: `Tests 2 passed (2)`.
- CARGO (slot 1, PJ-8-logs/pass.log): all pass (status=0).

## Notes
A section with no text at all also counts as a placeholder page (no non-empty line) and is skipped, per the card's literal rule. The APA title page (no brackets) still shows as Opening (limitation).

## Mac-only check
Create a Chicago project, open its peek in the Mac app (desktop path uses peek.rs): Opening shows the first real section, not "[Your name]...". A project with only the title page shows no Opening block.

## Document lines
"The project peek's Opening is the first section that is not a title page (every line a bracketed placeholder or the project's title); a project with only a title page shows no Opening. The APA title page has no brackets and still shows as the Opening (a limitation)."
