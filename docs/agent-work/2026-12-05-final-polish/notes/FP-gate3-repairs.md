# Gate 3 repairs (T571, agent-3bfe)

Both failures are test changes, not app changes. No app file touched, so no TSC run.
No assertion was loosened in (1). In (2) one numeric bound grew by one wrapped line, for the reason given below.

## 1. tests/fp-context-menu-top.spec.ts:44 -- Projects-page row menu, 420 px window

Symptom (GATE3-rerun6.log): in the scrolled pass, `getByRole('menu')` is not found.

Cause: a timing race in the test. The menu opens, and then the test's own scroll closes it.
- The test sets `main.library.scrollTop` and right-clicks with no frame in between. The browser fires that scroll's `scroll` event on the next frame. When the right-click lands in the same frame, the menu mounts first and the late `scroll` event then closes it. That is the intended rule in src/components/ContextMenu.tsx:177-194: any scroll of the list closes the menu.
- Probe evidence (node_modules/.cache/personal-word-beta/fp/T571-probe5.log): a verbatim copy of the test with a passive event log failed 1 of 3 runs with exactly this sequence:
  `set true -> ctx 218 ms -> menu+ 223 -> scroll MAIN top 201 at 224 -> menu- 230`.
  The scroll comes after the menu opens, `scrollTop` is unchanged, and there is no other scroll. With any idle gap before the click, the menu opens and stays (probe3/probe4 logs).
- elementFromPoint at the click point is the row's `BUTTON.outline-open.row-label` in both passes (probe1), so the click point is right.
- Which Wave 3 change caused it: not isolated. ContextMenu.tsx, Popover.tsx, context-menu.css and the test are all unchanged since a59c73b. The race already existed at Gate 2, which happened to win it; some timing shift in Wave 3 (inferred) makes it lose more often. A person's scroll always lands before their next click, so this is not an app regression.

Fix: tests/fp-context-menu-top.spec.ts, the scroll step in the :44 loop now waits two animation frames after setting `scrollTop`, with a comment explaining why. No assertion changed.

Before: GATE3-rerun6.log `✘ fp-context-menu-top.spec.ts:44 ... element(s) not found`; probe5 verbatim copy 1 failed of 3.
After (T571-final.log): full spec 3 passed. Then `-g "Projects-page row menu" --repeat-each=5 --workers=1`: 5 passed.
The "settled" probe copy also passed 3 of 3 in probe5.

## 2. tests/w9-research-panel.spec.ts:15 -- Cite here distance

Symptom: Cite here sits 705.78 px below the source title. The limit is < 700 (W9 plan step 2(b), "at a 420 px wide panel").

Cause: FP3B's line rail (intended, and required by the FP3B Opus review). With a source and a footnote the aside scrolls, so the rail shows. The panel then takes the rail gutter: src/components/scrollspy.css:19-24, `.research-panel.has-rail { padding-right: calc(var(--edge) + var(--rail-line) + var(--space-2)) }` = 24 px. With 24 px less width, the "Note" citation preview wraps to a third line (38.9 -> 58.4 px).
Probe (T571-probe1.log), same page with only the gutter set to 0: distance 686.28. With the gutter: 705.78. Every other block is the same height (font is -apple-system in both).

Fix: bound 700 -> 720, with a comment giving the reason in the spec. That allows exactly this one extra line (19.5 px) and keeps about the same headroom as before (~14 px), so any further growth still fails. The other checks (heading order, More details collapsed, override sentence, Authors label) are unchanged.

Before: `Expected: < 700  Received: 705.78125`. After (T571-final.log): `✓ w9-research-panel.spec.ts:15` (part of 4 passed).

## Plan differences
- None for the app. The W9 plan's "less than 700 px" (docs/agent-work/2026-11-10-ui-wave-9/PLAN.md:627-628) is now 720 because of the later FP3B gutter. The Opus reviewer should rule on it.

## Screenshots
None: nothing visible changed.

## Opus review, 2026-12-07 (agent-1620): APPROVED

1. fp-context-menu-top.spec.ts:44 -- a test race, not an app fault. Probe5 (verbatim copy) shows the only scroll event is the test's own, fired the frame after the right-click opened the menu, with scrollTop unchanged; ContextMenu.tsx:177-194 closes on any list scroll by design (MY58c). Menu code is unchanged in Wave 3. In real use a wheel or trackpad scroll's event lands before a person's next click; the one case it would not (right-clicking during trackpad momentum) closes the menu, which is the intended rule. The two-rAF wait changes no assertion.
2. w9-research-panel.spec.ts:15 -- accepted: 700 -> 720 with the reason in the spec. Cause proven by probe1 (gutter 0: 686.28; gutter 24 px: 705.78, only the Note preview grew). Ruling recorded: "Final polish ruling: W9 Cite-here distance bound is 720 px".
3. Re-run through the slot (fp/T571-review.log): both specs 4 passed; :44 --repeat-each=5 --workers=1 5 passed. Only the two specs and this notes file changed (git diff).
