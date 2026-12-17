# T1053 / SC-T -- Typing as section count rises

2026-12-17, w2x-trace. CLAIMED in headless previews on Apple silicon. Only this note changes in the project outside board bookkeeping.

**The largest measured contributor is the manuscript sidebar redraw on each edit, in both modes.** At 60 → 300 sections with scrolling on, the sidebar accounts for 2.57 of the 3.52 additional React render ms/key in Chromium and 1.80 of 2.77 in WebKit. Off, the corresponding amounts are 1.95 of 2.32 and 1.70 of 2.57. These are inclusive render measurements, rounded, not separate timings of layout or paint.

## What runs

- In `src/App.tsx`, the render passes the updated project, fresh handlers from `makeSidebarHandlers`, inline callbacks and collections into `ProjectSidebar` (2097 onward). Editing changes the project even when every title and row state stays the same.
- `src/components/ProjectSidebar.tsx`, `ProjectSidebar` builds sections by searching entries for each ordered id (486–487), then `group` creates rail items (890–914), maps the entire list through `entryRow` (975, 1304) and renders `SpyRail` (1309). Chromium recorded about one sidebar render above 0.2 ms per key. The profile isolates this subtree as a whole. It does not establish that the repeated find alone dominates.
- `src/editor/SectionSlots.tsx` also maps every entry, placeholders included. Its inclusive time grows more slowly here. It is absent in the off control. The residual also includes work outside both subtrees, such as App's `sessionWordsOf` scanning entry texts. Long sections could change the ranking.

## Matched experiment

Scratch `/private/tmp/scT.EZzw01` from the working tree at 09cd5ae1 with linked dependencies. Node 22, production Vite preview on 127.0.0.1:1420. Each size and mode got fresh browser storage via `seedSections`, one paragraph “Line n.” per section, continuous 50%, 1240 × 1415, first editor focused after settling, six warm-up characters. Observed 24 live on and one off. SC-8b's comparison varied text length, zoom and viewport. Its Intel timings are historical motivation only.

One diagnostic switch in scratch only. A React.memo comparator on ProjectSidebar normally returns false, then returns true during frozen blocks, leaving the same mounted sidebar DOM in place. No editor cap, document or save path changed. This can leave controls stale and must never ship.

All pairs are **normal / frozen**, milliseconds per key. In the profiling build (`react-dom/profiling`, nested React Profilers), blocks ran normal, frozen, frozen, normal. Each block typed 20 letters with Playwright delay 45 ms and checked 20 frame samples and a 20-character increase. Frame is the mean of two block medians (sorted index 10, keydown timestamp to first requestAnimationFrame callback, not paint). App, sidebar and slots are mean summed actualDuration per key, children included in App. WebKit's coarse clock and frame scheduling make individual frame differences noisy.

Burst is an independent regular React DOM build with profiling disabled, same comparator, reversed block order, 60 letters per block without delay. Wall time through a final layout read divided by 60 includes automation overhead. Each block checked the length increase. It measures throughput, not frame latency.

| Engine, sections, scrolling | Frame | App | Sidebar | Slots | Burst |
|---|---:|---:|---:|---:|---:|
| chromium 60 on | 5.80/5.10 | 2.08/1.44 | 0.80/0.00 | 0.27/0.33 | 4.21/3.07 |
| chromium 200 on | 9.70/7.00 | 3.83/2.54 | 1.95/0.00 | 0.45/0.64 | 6.97/3.75 |
| chromium 300 on | 13.10/9.30 | 5.60/3.34 | 3.37/0.01 | 0.73/0.98 | 10.73/4.41 |
| chromium 60 off | 7.25/5.60 | 2.43/1.31 | 1.17/0.01 | 0.00/0.00 | 3.52/2.04 |
| chromium 200 off | 8.80/6.30 | 3.58/1.83 | 2.21/0.01 | 0.00/0.00 | 6.75/2.79 |
| chromium 300 off | 11.40/7.50 | 4.75/2.50 | 3.12/0.01 | 0.00/0.00 | 10.32/4.15 |
| webkit 60 on | 10.00/8.50 | 1.95/1.60 | 0.43/0.00 | 0.23/0.45 | 6.03/4.92 |
| webkit 200 on | 10.50/10.50 | 3.75/2.20 | 1.60/0.00 | 0.30/0.35 | 9.68/6.22 |
| webkit 300 on | 11.50/8.50 | 4.72/2.47 | 2.23/0.00 | 0.38/0.75 | 13.09/7.17 |
| webkit 60 off | 8.50/9.50 | 1.85/1.05 | 0.72/0.00 | 0.00/0.00 | 4.87/3.81 |
| webkit 200 off | 10.50/13.50 | 3.40/1.55 | 1.72/0.00 | 0.00/0.00 | 8.54/5.54 |
| webkit 300 off | 11.50/8.50 | 4.42/1.95 | 2.42/0.00 | 0.00/0.00 | 12.93/6.48 |

The intervention eliminates the sidebar's measured growth. With scrolling on, the 60 → 300 burst penalty falls from 6.52 to 1.34 ms/key in Chromium and 7.06 to 2.25 in WebKit (about 79% and 68% removed). Off, it falls from 6.80 to 2.11 and 8.06 to 2.67 respectively. There is residual growth. Two blocks per condition support a direction, not a precise performance budget. In particular WebKit's 200 off frame reading got worse despite cheaper renders.

## For the coordinator

Propose a small sidebar card before SC-20, with SC-20 carrying the matched typing regression measurement. SC-20 is the scale check and currently has no Sidebar chain. Extract and memoize the manuscript list and rail inside ProjectSidebar for unchanged visible data. Pass stable row descriptors (id, title, order, open/active, selection and drag state), progress and stable event dispatch that looks up the current entry by id when invoked. Refresh on search results including body matches, edits to titles or groups, reorder and keyboard focus changes. Do not compare away the whole project or retain old menu callbacks. Check typing followed by Rename, Open beside, Delete confirmation, drag, keyboard navigation and search. Keep every visible editor live.

## Checks and reproducibility

Board-only SC-T. plancheck --checks SC-T returned “problems: 0” then “unknown card SC-T”. T1053 supplies the checks. First scratch builds lacked the icon and changelog, copied from project. First sandbox preview failed with listen EPERM. Approved local runs used the project slot wrapper and scratch working directory inside the driver. Scratch logs and harness are temporary, outside Git. See tests/trace.spec.ts, tests/burst.spec.ts, profile.txt (profiling main), src/main.tsx (ordinary main), mean.py and the engine logs in the scratch directory above. For a repeat use a fresh scratch copy, apply setup.py with tail.txt, run the first command below, then normal.py and the second command. The drivers set Node 22 PATH, build to PW_OUTDIR and invoke Playwright serially.

```
scripts/test-slot.sh --slot1 SC-T -- python3 /private/tmp/scT.EZzw01/run.py build chromium webkit
browser: chromium   typing   1 passed (39.1s)
browser: webkit     typing   1 passed (42.0s)
slot 1 released (SC-T) status=0
scripts/test-slot.sh --slot1 SC-T -- python3 /private/tmp/scT.EZzw01/burst.py build chromium webkit
browser: chromium   typing   1 passed (20.9s)
browser: webkit     typing   1 passed (26.6s)
slot 1 released (SC-T) status=0
```

Zero skipped. No product fix, new project tests, screenshots or document lines. Mac-only check outstanding when the switch is available. Compare typing in the first section of matched 60 and 300 short-section throwaway manuscripts with the sidebar expanded, scrolling off and on, then check sidebar selection and commands after editing.
