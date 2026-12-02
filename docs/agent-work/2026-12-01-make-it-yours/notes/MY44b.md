# MY44b -- small written defects, editor (T392)

Worker: agent-21dc (Claude Code, Haiku). Files: src/editor/commentAnchors.ts, src/research/citationActions.ts (+ their tests).

## 74 -- citation placed after a block quotation (docs/limitations.md:74)
Status: NOT REPRODUCED in my files. Left unchanged. Cause probably sits outside my paths.
- Checked: `buildQuoteInsertion` (src/editor/commentAnchors.ts:434-465). For a block quote (100+ words) with a footnote id, the footnoteReference is appended to the last paragraph inside the blockquote (lines 458-463). Existing test "builds a multi-paragraph quotation with its reference in the final paragraph" pins this (src/editor/commentAnchors.test.ts:291).
- Probe (temporary, reverted; test file restored byte-identical to git): inserted the output into a ProseMirror doc with the real schema at the end of a paragraph and mid-paragraph. The reference sat inside the blockquote's final paragraph in both cases.
- Short quotes stay inline with the reference as a sibling (test at :314).
- Not checked: the live editor path. `insertResearchNote` (src/App.tsx:1785-1810) uses `editor.chain().focus().insertContent(insertion)` and `insertFootnote` (src/App.tsx:1732-1739) uses `insertContent({type:"footnoteReference"})` at the caret. If the caret sits in the paragraph after a block quote, the reference naturally lands there. That is an App.tsx/caret question, outside my paths. Needs a real-editor check by the App chain holder before any change.
- No fix made. Plan says stop and ask only if it is a written decision; it is not.

## 75 -- comment anchors on identical passages (docs/limitations.md:75)
Status: ALREADY HANDLED in src/editor/commentAnchors.ts. Left unchanged.
- Anchors store exact positions (`from`/`to`) plus 48-character context, and `createCommentAnchor` is only called with a real selection (src/App.tsx:1571, 1621). Resolution uses those positions, not a text search (`resolveCommentAnchor`, lines 64-80).
- Legacy quote-only comments migrate only when the quote matches exactly once; two matches become "ambiguous" and resolve to null (lines 158-192).
- Edits map positions through the transaction (`mapCommentAnchors`, lines 215-281). A deletion of the passage detaches it instead of moving it to the duplicate.
- Existing tests that cover this (src/editor/commentAnchors.test.ts): "keeps the second identical occurrence when text is inserted before it" (line 100); "detaches a deleted occurrence instead of resolving the duplicate elsewhere" (line 269); "marks duplicate legacy text ambiguous rather than choosing the first occurrence" (line 214); "detaches only the duplicate whose text was deleted..." (beta fixture, line 517).
- Not checked: CommentsPanel.tsx:58-74 uses `migrateLegacyCommentAnchor` plus `resolveCommentAnchor`, which is anchor-based. The limitation text may predate the anchor model. Suggest the orchestrator mark the limitation stale once the owner confirms it in the app.

## Fail-first
No code change, so no fail-first run was needed. Test files are registered; no new tests were added.

## Checks
- `npx vitest run src/editor/commentAnchors.test.ts src/research/citationActions.test.ts`: 2 files, 27 tests passed.
- `npx tsc -b`: exit 1, all errors in other workers' files (src/components/ProjectLibrary.tsx:787; src/library/columnMenu.test.ts). `grep commentAnchors|citationActions` finds nothing.
- git diff of my four files: empty.
