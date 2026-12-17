# SC-8 mount cost: why a section takes ~107 ms to come alive (investigation, 2026-12-16)

Scratch copy: `/private/tmp/claude-502/s/429110363833/scratchpad/sc8trace/` (source copied 15:32 from the working tree, SC-8 uncommitted). Nothing in the real project was edited. Every browser run went through `scripts/test-slot.sh`, served the scratch build on port 1477, Chromium headless, production build with `VITE_SC_TRIAL=1`, 2560 x 1415, Page view, 1,500-word sections. Measuring spec: `sc8trace/tests/zz-sc8trace.spec.ts`; raw rows: `sc8trace/results/results.jsonl` (one JSON row per run, with the 1-minute load at start and end); variant sources: `sc8trace/variants/<name>/`; summaries: `sc8trace/agg.py`, profiles `sc8trace/results/*.cpuprofile`.

Each run does three phases:
- **Open**: reload, until all 24 bodies are live and the page is still. Chromium trace + `__scWindow` log.
- **Control**: the live set forced to the opening's 24 (no mounts), scroll down 100 px a frame to Section 13.
- **Scroll**: window free, the same 100 px a frame from Section 13 to Section 37 (24 mounts).

Reported: request-to-ready per mount (the SC-8 measure), main-thread task lengths from the trace, frames dropped (rAF gaps), render counts (scratch counters in App, sidebar, shell, FormatBar, slots, bodies).

Fixture note: SC-8 used words like `s12w1234` (8-9 characters). 200 such sections overflow the preview's localStorage, so every comparison row below uses 3-character words (`w42`). Only the first base run (long words, load 8) matches SC-8's fixture: open mounts 83 / 111 / 122 ms (median/p95/max), scroll mounts 24.9 / 35.2 / 55.9 ms. The N=20 and profile runs before the switch are marked "long words" and not used in comparisons.

## 1. Work or waiting?

**Work. There is no idle wait inside a span: the main thread is busy for the whole request-to-ready time (trace busy = span, to 0.5 ms).** But the 107 ms is not one section's work:

- **The 107 ms is an opening number, not a scrolling number.** During the opening, three mounts share one commit (`FILL_PER_FRAME = 3`) and the fill runs the main thread at 99-100% (busy 480-640 ms of 482-640 ms wall at 60 sections). Each span includes the other two bodies of its commit and the tail of the previous commit. Spans inside a batch go 25 -> 32 -> 39 ms; the first of each batch climbs to about 60 ms.
- **Confirmed by variant F1 (`FILL_PER_FRAME = 1`), 2 runs:** opening spans become flat, 27 ms median (26-28), p95 29. Total opening time is the same (~1.3 s). So one section's real cost while filling is about 26-27 ms, and the 3x is three mounts sharing one measured span.
- **While scrolling steadily (one mount at a time), each mount is one main-thread task.** Base, 60 sections, 6 runs (load 3.8-45): request-to-ready 27.0 ms median (24.9-30.7), p95 31.8. Longest task 39.6 ms median; 8 tasks over 33 ms per 24 mounts; main thread 59% busy; 0.6% frames dropped (up to 6.9% under load).
- **The same scroll over sections already live** (control, no mounts): longest task 22.6 ms; main thread still 52% busy; 0% dropped. So the scroll itself is already expensive. See cause B below.
- At 200 sections (base, 3 + 3 runs, load 5-15) the mount gets worse:
  - Mounts: 42 ms median, p95 56, longest task 62 ms, 21-54 tasks over 33 ms, 5.5% dropped (up to 62% under load 10-24).
  - The control with no mounts at all: 93-99% busy, longest task 58-430 ms.

## 2. Where the work goes

Sampling profiles (unminified scratch builds) and render counters:

**A. Opening start: a false "typing" pause, about 400 ms.** `useSectionWindow.ts` starts `lastKey` at 0, and `performance.now()` counts from navigation. So for the first 400 ms after the page loads, `typing` is true, and the fill is put off by the 400 ms timer.
- Trace: the first commit is at about 260 ms, the next at about 785 ms, and the main thread is only 103 ms busy in between.

**B. Steady scroll, and the part that grows with the project: the whole app re-renders every 2-3 frames.**
- `useWriteProgress` (`src/components/scrollspy.ts`, used by `src/app/useSidebarSpy.ts`) sets App state whenever scroll progress moves 0.001. In the mode, the scroller is the whole manuscript, so that is every ~250 px.
- Each such render runs App, which recounts every section's words (`sessionWordsOf`, App.tsx:213; 1.9 s of a 25 s profile at 60 sections). It also renders the sidebar, the shell, FormatBar (whose roving-list layout effect calls `getClientRects` on every render), and all 24 bodies.
- Counted: 450-600 App renders and 12,000-16,000 body renders over one 24-mount scroll.
- This cost shares frames with the mounts, and the word count grows with the project.

**C. Per mount, with B removed: about 22 ms, in roughly equal parts of 3-5 ms.** No single part dominates:
- creating the editor and parsing (`createEditor` ~4 ms);
- Tiptap's `EditorContent` calling `setProps({nodeViews})` after creation, which makes ProseMirror build the document's DOM a second time (~4 ms);
- the Pagination plugin reading `document.fonts.ready` per editor (~4 ms of forced style work);
- the FormatBar roving-list forced layout (~4 ms);
- React re-rendering the shell and all 24 bodies about 5 times per mount (`setBodies` hand-ups; 120 shell renders per 24 mounts);
- pagination itself (~5 ms) runs in a later frame, outside the span.

**Not the cause:**
- App's own `registerEditor` (no App render per hand-up).
- `usePaneScale`'s `setProps` on all live editors (6 ms in total).
- The two-pass bind on its own.

**20 / 60 / 200 sections (base):**

| Sections | All 24 ready | Scroll mount median | Control busy |
|---|---|---|---|
| 20 | 1.0 s | none (all 20 live) | 52% |
| 60 | 1.1-1.4 s | 27 ms | 52% |
| 200 | 1.3 s | 42 ms | 93-99% |

## 3. Confirmed by removal (median of 3 runs each, alternated with base; load in `results.jsonl`)

| Variant | What was removed | Result |
|---|---|---|
| D | `lastKey` starts at -Infinity | Opening, all 24 ready: 1235 -> 791-909 ms (60 sections); fill starts at 240 ms, not 640-790. Scroll unchanged. **Confirmed (A), but only when the mode mounts within 400 ms of page load** (a reload or a launch straight into a project, as the tests do). Opened from the Projects page seconds after launch, `performance.now()` is already large and there is no pause. At 200 sections the first commit came after 400 ms, so there was no gap there either. |
| F1 (2 runs, not alternated with base) | `FILL_PER_FRAME = 1` | Opening: longest task 25.8 / 27.2 ms, none over 33 ms (base: 45-130 ms, 7-9 tasks over 33 ms per opening). Spans 27 ms median. All-ready the same (~1.3 s). |
| B (test only) | Progress never set | Control busy 52% -> 13%. 60 sections: mount 27 -> 22.5 ms, longest task 39.6 -> 32, tasks over 33 ms 8 -> 0. 200 sections: mount 42 -> 33.4, busy 82% -> 27%. **Confirmed (B).** |
| P+D (candidate fix) | Progress threshold 0.001 -> 0.01, plus D | 60 sections: mount 22.6 ms, p95 24.2, longest task 28-36, 0-2 tasks over 33 ms, busy 23%, 0.4% dropped. 200 sections: mount 33.2, p95 35.7, longest 42, busy 34%, 2.6% dropped (base: 66.7 ms, 40% dropped in the same series under load 7-24). |
| W | Word total cached per project object | 200 sections: busy 82% -> 56%, mount 42 -> 33.7, longest still 61. Part of B. |
| G | `document.fonts.ready` read once | 24.4 ms vs 27; inside the noise. **Not confirmed.** |
| M (test only, loose memo) | Slots skip re-render when their inputs are equal | No gain while B is present. |
| B+G+M+D | All of the above | 60 sections: 16.4 ms median, p95 18.5, longest 25 ms. Matches the trial's 11-17 ms. G and M were not separated; at 200 sections untested. |

Opening numbers in the P+D series are unreliable: load reached 23-84 in two of those runs. The opening effect is taken from D and B+D in series 1 and 2.

## 4. Recommendation

**1. SC-8 repair, 2 lines, `src/editor/useSectionWindow.ts`:**
- `FILL_PER_FRAME = 1`: no opening task over 33 ms, at the same total time (2 runs).
- `const lastKey = useRef(Number.NEGATIVE_INFINITY);`: all 24 ready about 350-450 ms sooner, but only after a reload or a launch straight into a project.
- No risk to typing (the 400 ms pause after a real key is unchanged), undo, comments or saving.
- **Not closed by anything small:** after D, all 24 are ready at 790-910 ms against the trial's 275 ms. Fill work stays about 25 ms per mount in every variant, B+G+M+D included. Closing that needs cheaper mounts (2C, profile-only, so a guess).

**2. New small card before SC-23, 1 line, `src/components/scrollspy.ts` (`useWriteProgress`):** only update when progress moves 0.01 or reaches 0 or 1.
- Display-only state, so no risk to typing, undo, comments or saving.
- It also changes the ordinary writer outside the mode. `tests/scrollspy.spec.ts` (k) checks 1 and 0 to 2 places, and the middle to 0.1. The variant keeps 0 and 1 exact, so it should pass, but I read that test and did not run it.
- It thins one trigger; it does not remove the cost. Any other App render (typing goes through `mutate`) still recounts every word and re-renders the 24 bodies. Typing in the mode was not measured.
- A writer sees the active sidebar line's fill move in 1% steps instead of 0.1%.
- Separate issue for the owner: in the mode, that fill shows progress through the whole manuscript, not the section.
- Brings 60 sections under the limit while scrolling: about 23 ms per mount, longest task about 28-36 ms.
- At 200 sections it only reaches about the limit (33 ms median, 42 ms longest).
- A cleaner version (the same card, a bit larger) keeps the progress out of App and lets only the rail re-render.
- Optional in the same card: W, cache the word total (App.tsx, about 6 lines).

**3. Under 33 ms with margin at 200 sections** needs the per-mount trims (G/M kind):
- stable props and memo on the slots, so hand-ups stop re-rendering 24 bodies;
- reading the fonts once.
- That is a medium card. Its parts are not separately proven, and the memo carries a stale-handler risk to typing and to the active-body hand-ups.

**For SC-20:** time one mount per task, or with `FILL_PER_FRAME = 1`. The request-to-ready span over-counts the opening about 3x.

## What a writer would notice without the fixes
- At 60 sections: an occasional 35-40 ms hitch while scrolling into new sections, 45-75 ms stalls while the opening fills in, and (only after a reload or a launch into a project) about 0.4 s more before nearby sections fill in.
- At 200 sections: scrolling itself is slow (main thread 93-99% busy even with no mounts), with visible stutter whenever the machine is loaded.

## Still uncertain
- **Chromium only.** Not WebKit, not the Mac app.
- **The machine was busy** (load 4-84; logged per run). Medians were taken from alternated runs.
- **The per-part split in 2C comes from sampling profiles**; only B, D and F1 were proven by removal.
- **All comparison rows (60 and 200 sections) use short words**, and SC-8's long-word fixture would be slower.
- **Run counts:** F1 and N=20 have two runs each; everything else has three or more.
- **The P+D row's base is the noisy series-3 one** (66.7 ms at 200 sections). The quieter series-2 base was 42 ms.
- **The P threshold (0.01) has not been looked at on screen.**
