# MY30b -- on-screen and exported typefaces (T461, agent-329a)

Coordinator ruling (owner to confirm): the stored `documentSettings.font` stays the EXPORT font; one new optional key `documentSettings.screenFont` holds the on-screen font; absent = the editor follows `font` exactly as before.

Fail-first (notes/MY30b-failfirst.txt): 4 failed before the fix (validateProject accepted `a;b` as screenFont; documentFontStack ignored a chosen family and a keyword). The "export is identical with and without screenFont" test passes before and after on purpose (a guard).

## Changes
- src/research/types.ts: `screenFont?` on DocumentSettings. src/templates/templateFile.ts: `screenFont: word` in DOC_KEYS (the Record needs every key).
- src/model.ts: validateProject checks `screenFont` with `safeFontFamily`. Save, snapshot, archive, duplicate carry `documentSettings` whole (src/model.test.ts round trip now includes it). Rust: `documentSettings` rides in the flattened extra map (store.rs has no per-field check), so nothing to change there; no Rust test run.
- src/editor/documentFont.ts: `documentFontStack(font, interfaceFont, screenFont?)`; a safe custom family (via customTypeface) becomes `"Name", system-ui, sans-serif`; a keyword screenFont replaces `font`; unsafe or absent = unchanged. src/Writer.tsx: one argument added at the call.
- src/settings/defs/documentLook.ts: Page tab groups "On screen" (Typeface; default "As before") and "Exported document" (Typeface, default Times New Roman; buttons-only "Copy from on screen"). Lists = Sans/Serif/Mono plus every added and installed family.
- Changing the export typeface (Settings row or the Export panel's dropdown, src/export/ExportPanel.tsx) first pins `screenFont` to what the editor shows now, so the editor never moves when only the export font is changed. Today a custom export font such as Georgia shows the interface font in the editor, so that is what is pinned ("sans").
- "Copy from on screen" sets both to the face shown on screen.
- Tests: src/settings/documentLook.test.ts, src/editor/documentFont.test.ts, src/model.test.ts, src/export/pdf-fonts.test.ts (screenFont never reaches Word or PDF blocks; the earlier verdict and body-text tests there already cover "embeddable font reaches body text" and "non-embeddable falls back with a reason before export"), tests/my-document-fonts.spec.ts.

## Only a native run can show
- An installed font (the preview has no installed-font list) in the editor and in both dropdowns.
- The Export panel's status line for a chosen installed font (Word names it, PDF embeds it or falls back with the reason, e.g. Futura is a collection file).
- Word naming it, and a PDF using it in body text.

## Not done / notes
- The editor's mono-only behaviours (Writer.tsx `font === "mono"` checks, toolbar paragraph.tsx) still read the stored `font`, not `screenFont`.
- src/Writer.tsx toolbar-fit deps still list only `documentSettings?.font`.

## Owner hand-test (built app)
1. Settings, Page tab: "On screen" Typeface starts at "As before"; "Exported document" shows Times New Roman.
2. Pick an installed font under On screen: the editor changes, the Export panel's typeface does not.
3. Pick another under Exported document: the editor does not change; the Export panel notice names Word and PDF behaviour.
4. Press "Copy from on screen": the exported typeface becomes the on-screen one.
5. Export both: Word names the exported font; PDF uses it only if the notice says it embeds.

## Opus review, 2026-12-02 (first review): REJECT, three small required changes
Ran: `npx tsc -b` exit 0; `npx vitest run src/settings src/editor src/export src/model.test.ts src/layoutPrimitives.test.ts src/templates src/fonts` 58 files, 827 passed; no existing snapshot changed. In one slot: build ok, my-document-fonts + layout-invariants + features + my-settings-tabs 79 passed, 10 skipped (screenshot tests), 0 failed.
Read: with no screenFont the editor stack is as at HEAD (serif/mono keywords; any other value, custom names too, shows the interface font). Rust keeps documentSettings whole in the flattened extra map and checks no field inside it, so no cargo test is needed. All eight Writer.tsx markers are present.
Required:
1. src/Writer.tsx:589, :675 and the deps at :1040, plus src/toolbar/groups/paragraph.tsx:42 (outside this task: the coordinator routes it) must test the on-screen face (`screenFont ?? font`) for "mono". Once the pin decouples the two, changing only the export typeface of a screenplay project away from Courier drops screenplay Tab and the styles dropdown while the editor still shows Courier.
2. src/templates/templateFile.ts:49: the screenFont check must use safeFontFamily, not `word`. Today an imported template can carry an unsafe screenFont that validateProject later refuses, so a project made from it fails to save.
3. src/settings/defs/documentLook.ts:12 KEYWORDS: the "Exported typeface" list says "Sans (the interface font)", which is wrong for exports (Arial in Word, Noto Sans in PDF). Use the Export panel's labels for the export list.
Rulings: keep the pin (it is the only way to separate the two without changing existing projects; it happens once, keeps the face on screen, and "As before" removes it). Keep both typeface controls, with the same labels. Blank's "Sans" is today's behaviour (src/templates.ts:34 at HEAD).
Recommended: validateProject should drop an unsafe screenFont rather than refuse the whole project.
Follow-ups: show the PDF embed line under the Settings row too; the plan's groups also list size, line spacing and margins; "Copy from on screen" copies "sans" as Arial/Noto Sans, not the interface font shown.

## Repair (agent-d4f6, after the first Opus review)
Fail-first: 4 failed before the fix (see MY30b-failfirst.txt): onScreenFace missing, export labels list missing, template screenFont `a;b` accepted, validateProject threw on an unsafe screenFont.
1. `onScreenFace(settings)` in src/editor/documentFont.ts (`screenFont ?? font`); used in Writer.tsx indentKeys and Tab, in src/toolbar/groups/paragraph.tsx (screenplay styles dropdown), and `documentSettings?.screenFont` added to the toolbar-fit deps. paragraph.tsx registered to T461 (unowned). A browser step in tests/my-document-fonts.spec.ts: screenplay project, change only the exported typeface, the styles dropdown stays and Tab still cycles to "scene".
2. templateFile.ts DOC_KEYS: `screenFont` uses `safeFontFamily`. validateProject now DELETES an unsafe screenFont (the project loads) instead of throwing; the earlier "rejects" row was removed from the it.each and replaced by a drop test.
3. `exportKeywordOptions` (documentFont.ts) is the one export keyword list; the Export panel and the "Exported document" row both use it ("Sans (Arial in Word, Noto Sans in PDF)"). The On screen list keeps "Sans (the interface font)".
Checks: tsc -b clean; vitest settings/editor/export/model/layoutPrimitives/templates/fonts/toolbar 837 passed (before the browser steps).

### Follow-ups, not done now
- The plan says each of the two groups also carries size, line spacing and margins; only the typefaces are built.
- "Copy from on screen" stores the keyword "sans" when the screen shows the interface font, which exports as Arial/Noto Sans, not the interface font shown.
- The PDF embed line could also show under the Settings row.
- Notes and the bibliography keep the bundled fonts.

### Owner hand-test (built app), eight steps
1. Settings, Page tab: On screen shows "As before"; Exported document shows the project's export face.
2. Open the Export list: Sans reads "Sans (Arial in Word, Noto Sans in PDF)". The On screen list says "Sans (the interface font)".
3. Pick an installed font under On screen: the editor changes, the exported typeface does not.
4. Pick another installed font under Exported document: the editor stays; the notice names what Word and PDF will do.
5. In a Screenplay project change only the exported typeface to Times New Roman: the editor stays Courier, the screenplay styles dropdown stays, and Tab still cycles scene styles.
6. Press "Copy from on screen": the exported face becomes the on-screen one.
7. Import a template file whose screenFont holds `;` or `{`: it is refused; a normal project never fails to save over it.
8. Export to Word and PDF: Word names the exported font; the PDF embeds it only when the notice says so; the on-screen choice never appears in either.
Browser: tests/my-document-fonts.spec.ts 6 passed; with features, editor-toolbar and ci-indent in the first slot run 35 passed (my 3 then-wrong label expectations were fixed and the spec re-run alone: 6 passed). The screenplay browser step was not seen failing first (it needed a doctored Writer.tsx); the unit test on onScreenFace was.

## Opus re-review, 2026-12-02: APPROVE
All three required changes are in. Ran: `npx tsc -b` exit 0; vitest (settings, editor, export, model, layoutPrimitives, templates, fonts, toolbar) 60 files, 837 passed. In one slot: build ok; my-document-fonts, features, editor-toolbar, ci-indent, my-prose and layout-invariants 80 passed, 8 skipped (screenshot tests), 0 failed.
- model.test.ts: compared the it.each table with HEAD. The only other row is pageLayout.marginsLinked, from another task. The screenFont reject row was never at HEAD, and the new drop test is right: an unsafe font name should be dropped, not cost the person their project.
- Ruling on wording: "Courier New" for mono is right. It matches "Times New Roman" in the same list and the Export panel's label at HEAD.
- The screenplay browser step can fail: with the old `font === "mono"` checks, the pin turns the stored font to serif and the styles dropdown disappears, so the `toBeVisible` after the change would fail.
