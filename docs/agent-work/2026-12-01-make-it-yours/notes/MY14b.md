# MY14b -- Projects date and choice fields

## Changes

- Reused the shared `Dropdown` for Choice cells and the Add-column Type field. The Choice menu stays visible above the outline cell while editing.
- Date cells use a square, app-styled text field with an explicit `YYYY-MM-DD` hint. Only real ISO calendar dates are saved; invalid drafts remain in the field and are marked invalid.
- Kept unknown property kinds and their additive definition fields when parsing the library. Values are cloned as JSON values, including non-string values, so an unrelated library update does not erase data from a newer schema. Unknown fields render read-only in this version.
- Applied the shared dialog field style to the Type dropdown and Choices textarea. No package was added and no layout spacing was introduced.

## Verification

- Fail-first unit check: before the parser change, the unknown-kind preservation case failed because the definition was dropped. After the change, `npx vitest run src/library/properties.test.ts --reporter=dot` passed (10 tests).
- Fail-first clipping check: with the focus-scoped property-cell overflow rule removed, the new browser assertion observed `overflow: hidden` instead of `visible`. Restoring the rule made the focused cell popup visible.
- `npx tsc -b --pretty false` passed.
- `npx prettier --check` passed for the changed TypeScript and Playwright files.
- Built preview and ran `tests/my-columns-fields.spec.ts`: 2 passed. The flow covers keyboard choice selection, date save and invalid-date rejection, Type selection, and stored values.
- Captured and inspected both light and dark screenshots for the date row, open choice row, and Add-column dialog in `notes/my14b-shots/`.

## Limits

The screenshots and browser run use the Chromium preview; they do not establish native macOS WebKit behavior. No native app or owner project data was used.

## Review repair (agent-be78)

The layout guard reproduced the rejection: `src/styles.css` had 108 spacing declarations against a budget of 106. The dialog input, select, textarea, and property Type button now share the existing `--space-3` padding declaration. The rule retains each selector and its padding value. No budget entry changed.

Reran the layout guard together with the property unit tests: 13 passed. The scoped diff check passed. The visual evidence above is from the earlier Chromium run.

## Opus review, 2026-12-02 (Claude Code, Opus reviewer) -- APPROVED

Ran: `npx tsc -b` (clean); `npx vitest run src/library src/layoutPrimitives.test.ts` (pass; budget guard green, `src/styles.css` within 106, `src/layoutBudget.json` styles.css entry unchanged at 106); built preview, slot 2: `tests/my-columns-fields.spec.ts` 2/2 pass. Read: `git diff cc94462 -- src/styles.css src/library/properties.ts src/library/properties.test.ts src/library/outline.css`, `src/library/PropertyCell.tsx`, `src/library/PropertyEditor.tsx`, `src-tauri/src/store.rs:253-274`. Looked at three of the six worker screenshots (choice-row-light, date-row-dark, add-column-light); all six predate the padding repair, which touched only dialog padding.

Findings:
- Forward compatibility: `parseProperties` keeps unknown kinds with their extra fields, `parseValues` keeps any JSON value; unit test proves a library with kind "rating-v2" and object/number values survives parse, an unrelated add, serialise and reparse unchanged. Native side stores library.json as opaque JSON (`store.rs:264-273` only validates it parses), so nothing is lost there. Unknown kinds and non-string values render read-only (`PropertyCell.tsx` `editable`/`knownKind`).
- Values stored as before: ISO `YYYY-MM-DD` strings (only real calendar dates saved) and the chosen text.
- Fields: shared `Dropdown` for Choice and Type, square 1 px `--line` borders, `--paper` surface, `--ui-font`, no hover fill or weight rule of its own, keyboard path covered by the spec. Owner follow-up from answer 15 done: `.property-editor` lines are gone from outline.css; select/textarea are in the dialog field rule.
- Budget: repair verified (count back within 106, no number raised).

Not blocking, follow-ups:
1. The date hint is clipped at the default column width: empty date cells read "YYYY-MM-DC" (choice-row-light.png, date-row-dark.png). Fix in a later Projects-chain task: a shorter column min width rule via primitives or a narrower hint; not a reason to hold the wave.
2. The Choices textarea still shows the browser's resize grip (add-column-light.png); small, owner may not mind.
3. `src/library/properties.ts` and its test were reformatted wholesale by Prettier (many unrelated lines); harmless but noisy for the wave commit.
4. Chromium only; native WebKit look of the dropdown and date field is CLAIMED, owner to glance at it.
