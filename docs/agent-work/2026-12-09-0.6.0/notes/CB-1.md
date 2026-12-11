# CB-1 (T649) -- A picture inserted late shows its picture, in the editor and in Read view
Worker: b3-cb1 (Opus). Investigate card (Decision 6). State: in review (CLAIMED, not VERIFIED).

## Tests written
- `tests/cb-late-image.spec.ts` (new):
  - main walk: insert a PNG in section One, a JPEG in section Two, switch sections, open a split pane, close it, open Read view, leave for a second project tab and come back, editor again, Read view again. After each move every `figure.doc-image` must show an `img` that is complete with `naturalWidth > 0`; the failure line names the move.
  - (a) and (b) of card step 2. `src/editor/media.test.ts` has no DOM (vitest runs without a DOM library) and cannot build a node view, so (a) and (b) are in the browser spec, as the card allows. `src/editor/media.test.ts` is not changed.

## Fail-first (untouched tree)
Run 15:36-15:38 on slot 2 (log `node_modules/.cache/personal-word-beta/v6/CB-1-logs/failfirst.log`). REPRODUCED, at move 6.
```
1. insert a picture in section One: editor 37a39f05: ok
2. insert a different picture in section Two: editor 590cc40d: ok
3. switch to section One: editor 37a39f05: ok
4. switch back to section Two: editor 590cc40d: ok
5. open section One in a split pane beside Two: editor 590cc40d: ok | editor 37a39f05: ok
6. close the split pane: editor 590cc40d: stand-in, no picture
7. open Read view: read 37a39f05: ok | read 590cc40d: ok
8. open a second project in a tab, then come back: read 37a39f05: ok | read 590cc40d: ok
9. back in the editor, section One: editor 37a39f05: ok
10. open Read view again: read 37a39f05: ok | read 590cc40d: ok
  1) tests/cb-late-image.spec.ts:99:1 > a picture inserted late paints after section switches, a split pane and Read view
    Error: after "6. close the split pane": every picture painted
    - Array []
    + Array [
    +   "editor 590cc40d: stand-in, no picture",
    + ]
    - Timeout 15000ms exceeded while waiting on the predicate
```
The first move after which it fails: **6, closing the split pane**. The pane that stays open loses its picture and keeps the dashed stand-in for good. Read view (7, 10) and a round trip through a second project tab (8) were fine in Chromium.

(a), first form (forced revoke through a wrapped `URL.createObjectURL`): failed, `editor 187d2bc5: empty frame (src did not load)`. This is the owner's symptom shape (an `img` with a dead address), but the revoke is forced by the test; no product path was seen doing it. See "Card says / code says" below.
(b), first form: failed for a spec reason, not a product one: after the reload the project opens on "Opening", not section One (`figure.doc-image` count 0). Repaired in the spec.

Second untouched-tree run (16:08-16:10, log `v6/CB-1-logs/failfirst-ab.log`) of the final three tests. `src/Writer.tsx` and `src/app/useProjectAssets.ts` were put back to their HEAD text (checked equal to `git show HEAD:`) for the build only and the fixed text was copied back right after it ("fixed files restored" in the log; diffed equal afterwards):
```
  x  1 tests/cb-late-image.spec.ts:99:1 > a picture inserted late paints after section switches, a split pane and Read view
  x  2 tests/cb-late-image.spec.ts:168:1 > (a) a picture shown in the pane that stays never keeps an address another pane revoked
  ok 3 tests/cb-late-image.spec.ts:198:1 > (b) a picture whose resolver found nothing is asked again when the resolver is installed again
    Error: after "6. close the split pane": every picture painted
    +   "editor 590cc40d: stand-in, no picture",
    Error: after "close the pane beside": every picture painted
    +   "editor 187d2bc5: stand-in, no picture",
```
(b) passes on the untouched tree: it is a guard, not a reproduction. What it shows: a resolver result of null is not remembered, so once the bytes are back the picture paints. Coming back from the Projects page also mounts a fresh editor, so it does not by itself prove the listener refresh in `media.ts` (unchanged).

## Step 4: where it goes wrong (temporary debug run, 15:45-15:46, log `v6/CB-1-logs/debug.log`)
Temporary `console.debug` lines at: resolver set and cleared (the Writer effect in `src/Writer.tsx`, the project effect in `src/app/useProjectAssets.ts`), resolve result (both resolvers); `URL.revokeObjectURL` and `img` load/error were caught by a page script in the spec. All of them removed after the run (both product files diffed identical to their copies taken before the debug lines). Blob addresses shortened to their ids; "Writer One" means the pane showing section One. Excerpt around moves 5 and 6:
```
CB1 resolver set by Writer One                      <- the right pane (One) mounts and takes over the one shared resolver
CB1 resolve (Writer) One 590cc40d 0826e044-...      <- the LEFT pane's picture (Two's) is re-asked through the right pane's resolver
CB1 resolve (Writer) One 37a39f05 b5f42b63-...
CB1 img load 0826e044-...
CB1 img load b5f42b63-...
CB1 ---- move: 5. open section One in a split pane beside Two
CB1 resolver cleared by Writer cleanup One [0826e044-..., b5f42b63-...]
CB1 revokeObjectURL 0826e044-...                    <- the address the left pane was showing
CB1 revokeObjectURL b5f42b63-...
CB1 ---- move: 6. close the split pane              <- no "resolver set" follows: the left pane stays on the stand-in
```
(The App resolver is set only when the open project changes: `resolver set by App` appears at project open and after the tab round trip, never after a pane closes.)

## Cause (step 5)
There is one shared picture resolver (`setImageSourceResolver`, `src/editor/media.ts`). Every Writer pane installs its own wrapper when it mounts and, in its clean-up, sets the shared resolver to nothing and revokes the addresses it made (`src/Writer.tsx`, the effect that calls `setImageSourceResolver`). When the right pane closes, its clean-up clears the resolver that the left pane's pictures are using; every live picture reloads, finds no resolver and stays on the dashed stand-in. Nothing puts a resolver back: the App sets one only when the open project changes (`src/app/useProjectAssets.ts`). The same happens after any section change in one pane while the other pane shows a picture.

## Option chosen: C (one shared address cache per picture, revoked only when the project changes; the per-Writer cache and its revoke loop deleted)
- Why C: the cause is the per-pane install/clear/revoke itself. C removes it: the Writer effect goes, so the only owner of the shared resolver is the open project (`useProjectAssets`), which already clears it and revokes every address only when the project changes. Pane opens, closes and section switches no longer touch the resolver or revoke anything. It is also the smallest change, and it shrinks `src/Writer.tsx` (Writer budget).
- Why not B: the pane that closes is the one that installed the resolver last, so "cleared only by the pane that set it" still clears it (same stand-in); and if it did not clear it, its revoke loop would kill the addresses the other pane is showing (an empty frame, the owner's symptom).
- Why not A: one resolver per pane (`Image.configure({ resolve })`) also works, but it needs the resolver threaded through `documentExtensions()` (`src/editor/extensions.ts`, not on this card) and keeps a per-pane cache and revoke loop; more code for the same result.
- Why not D: asking again on a failed paint or a null result does nothing here: after the pane closes there is no resolver to ask.
- CB-2: the resolver is no longer cleared by any pane, so the pane-close case that CB-2 is about is settled by this change too (C, not A or B: the card names A or B for this; C settles it the same way, because no pane clears the shared resolver any more). CB-2's owner should read this section; `setImageSourceResolver` keeps its signature (no `owner` parameter was added).

## What changed (option C only)
- `src/Writer.tsx`: the effect that installed a per-pane wrapper with `setImageSourceResolver`, kept a per-pane address cache, cleared the shared resolver and revoked its addresses on clean-up is deleted (30 lines), with its `setImageSourceResolver` import and the `resolveAsset` name in the props destructure. 1,657 -> 1,627 lines (budget 1,678; not raised).
- `src/app/useProjectAssets.ts`: the project's resolver and `resolveAsset` (Read view) both answer from `imageCache` first, so one blob address per picture is made and shared by every pane and Read view; addresses are still revoked only in the project-change clean-up, as before. Plus a two-line comment saying the resolver is set and cleared only here.
- `tests/cb-late-image.spec.ts`: new (three tests). `src/editor/media.test.ts`: not changed (it has no DOM, so it cannot build a node view).
- Nothing stored changes (asset bytes, asset ids, project file untouched).

## Card says / code says (Decision 9)
- Card step 2 (a): "a node view whose resolver returned a `blob:` URL that was then revoked re-resolves instead of keeping the dead URL". Code: no product path revokes an address under a live picture without also re-asking it, except through the per-pane clean-up this card removes. The first form of (a) forced the revoke by wrapping `URL.createObjectURL`; it fails by construction and only option D could pass it, so it would have chosen the option for me. (a) now drives the same thing through real moves: a picture is shown, a second pane opens and closes, and the picture must be painted with an address that was never revoked (every `URL.revokeObjectURL` is recorded by a page script).
- Card step 2 (b): through real moves: the picture's bytes are taken out of the browser store, the page reloads (resolver returns null: stand-in), the bytes are put back, the person leaves for the Projects page and comes back (the project's resolver is cleared and installed again; the editor also mounts again), and the picture must paint. The first draft used "open a pane beside" as the resolver change; after option C a pane no longer installs a resolver (only a project change does), so the move was changed before any run of that draft.
- Card Files line names `src/App.tsx` and `src/components/ReadDocument.tsx`: neither needed a change. `src/app/paneWriter.tsx` still passes `resolveAsset` to `Writer`, and `Writer`'s prop type still declares it, now unused: removing it means changing `PaneWriterArgs` and the `src/App.tsx` call (held by ED-5 in this batch). Left for a later App-chain card; harmless.

## Not reproduced: the owner's "empty frame"
The owner saw an empty frame with the picture's proportions (an `img` whose address died), in the editor AND in Read view (FP44b 17, 19, 32). In Chromium the walk gives the dashed stand-in after a pane closes, not an empty frame, and Read view always painted (moves 7, 8, 10). Read view never used the shared resolver; its addresses are revoked only when the open project changes. So the Read-view half of the owner's report is not explained by what was found here. C does remove the one path that revoked addresses while another pane could still be showing them (the per-pane revoke loop), which is the only empty-frame mechanism the code shows; whether that is what the owner saw in WebKit is inferred, not shown.

## Second finding, NOT fixed (outside options A to D): the Mac app's content policy blocks `blob:` pictures
- `src-tauri/tauri.conf.json` line 24, `"csp"`: `img-src 'self' asset: data:` -- no `blob:`. Every editor and Read-view picture is shown through a `blob:` address (`URL.createObjectURL` in `src/app/useProjectAssets.ts`). The browser preview sends no such policy, so no browser test ever met it.
- Probe (temporary test, run once 16:22-16:24 on slot 2 with the policy above added to the page as a header, then deleted from the spec; log `v6/CB-1-logs/pictures.log`): a picture inserted first thing in a fresh project, no split, no second tab:
  ```
  PROBE editor: editor 37a39f05: empty frame (src did not load)
  PROBE read: read 37a39f05: empty frame (src did not load)
  ```
  That is exactly the owner's symptom (FP44b 17: a selected frame with the picture's shape and corner handles, no picture, no "Image" stand-in; 32: the same in Read view), in both places, which the pane-close cause above does not give (that gives the dashed stand-in, and never touches Read view).
- So the owner's empty frame is most likely this policy, not the pane close (INFERRED: shown in Chromium with the policy applied; that Tauri 2 sends the policy to WebKit without adding `blob:` is not checked; no native run). It would hit every picture in the Mac app, not only late ones.
- Not fixed here: the cause is outside A to D, and the file is on the Rust chain (Decision 3), not on this card. The likely fix is one word, `img-src 'self' asset: data: blob:`, in `src-tauri/tauri.conf.json`; it loosens the app's content policy, so it is the owner's call. Sent to the coordinator.

## Mac-only check (hand-test sheet)
- In the Mac app, a fresh project: insert one picture. Expected: the picture is drawn in the editor and in Read view. If it shows an empty frame of its shape, the content-policy finding above is the cause.
- Owner's repeat steps (HANDOFF.md, "Bugs for 0.6.0", first line; NATIVE.md 3.1): with two projects open in tabs (a project and an imported copy of it), in the copy insert a JPEG picture late (after the section already has text), switch sections, open a section beside (split) and close it, switch project tabs and back, then open Read view. Expected: the picture is drawn every time, in the editor and in Read view; never the dashed "Image" stand-in and never an empty frame of the picture's shape.
- Same in the Mac app with a split pane: picture in the left pane, open another section on the right, close the right pane: the left picture stays drawn.

## Document lines
- `docs/limitations.md`: nothing to add. If FIN-1 finds a line about pictures going blank after a split pane closes, it can go.
- `docs/changelog.md` (0.6.0, Fixed): "A picture no longer turns into the 'Image' placeholder in one pane after the pane beside it is closed or changes section."

## Acceptance check (after the fix)
- TSC: `npx tsc -b` exit 0 (15:50).
- UNIT(`src/editor/media.test.ts`) + GUARDS + RATCHET: `npm test -- src/editor/media.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/fileSize.test.ts` -> Test Files 5 passed (5), Tests 66 passed (66) (15:51).
- E2E(`tests/cb-late-image.spec.ts tests/assets.spec.ts tests/split-view.spec.ts`), slot 1, 16:12-16:15, log `v6/CB-1-logs/accept.log`: **39 passed (1.9m)**, none failed, none skipped. The walk now reads `6. close the split pane: editor 590cc40d: ok`, every other move ok.
- Chicago output: not touched (no export file changed). Screenshots: none (no visible look changed; the fix only stops pictures going blank).
- Chromium only: the WebKit check is the Mac-only line above.
- Other picture specs (Decision 7), slot 2, 16:22-16:24, log `v6/CB-1-logs/pictures.log`: `tests/cb-late-image.spec.ts tests/my-images.spec.ts tests/editor-toolbar.spec.ts tests/my-duplicate.spec.ts tests/my-read-contents.spec.ts tests/t251-marker-image.spec.ts tests/w0-assets.spec.ts tests/rich-import.spec.ts tests/markdown-roundtrip.spec.ts tests/my-defaults.spec.ts` (plus the probe) -> **61 passed (1.1m)**, none failed or skipped.
- GUARDS re-run after the last spec edit: Test Files 3 passed (3), Tests 33 passed (33).
- `revokeObjectURL` across `src/`: the only one that touches picture addresses is the project-change clean-up in `useProjectAssets.ts`, so a shared cached address cannot be revoked by anything else (the others are downloads, the PDF pane and the export preview).
