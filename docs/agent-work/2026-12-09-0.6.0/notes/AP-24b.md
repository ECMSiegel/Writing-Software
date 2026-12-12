# AP-24b -- Notice when the snapshot before a citation-style switch cannot be saved (T784, fu-ap24b)
State: CLAIMED (Chromium preview only).

## What changed
- `src/settings/store.ts`: `OpenProject` gains optional `notify`; `bindProject(project, mutate, snapshot = null, say = null)` (old callers unchanged; the parameter is not named `notify` because the module has a `notify()` of its own). `SettingDef` unchanged.
- `src/settings/defs/citationStyle.ts`: `switchTo` wraps `snapshot(...)` in try/catch; on failure (the snapshot or the flush inside it) it calls `notify?.("Could not save a snapshot -- the citation style was not changed.")` once and returns. Other returns (same style, no project, other project, no snapshot route) never notify.
- `src/App.tsx`: one line, `bindProject(project, mutate, snapshotNow, setNotice)`. Still 2,612 lines (budget 2,699).
- `src/settings/citationStyleSetting.test.ts`: two new cases (notice once with the text; no notice on the other returns); existing "a snapshot that fails: no switch at all" passes unchanged.
- `tests/ap-switch-move.spec.ts`: new test "a snapshot that cannot be saved ..." through Settings > Writing > Citation style > APA 7, failure injected in the spec only (`Storage.prototype.setItem` throws for keys containing `snapshots.`). No product test hook.
- `docs/limitations.md` (APA switching bullet): comment sentence now "a comment whose quoted words appear twice in a section the switch changes can come loose, and switching back does not re-attach it"; snapshot sentence now says the app shows a notice and the style is not changed.
- `docs/user-guide.md`: checked, nothing false; not changed.

## Fail-first
- Unit (the notice line commented out in citationStyle.ts, then restored): `x a snapshot that fails: the notice is called once, with the plain text`, 1 failed | 19 passed. Restored: 20 passed.
- E2E on a scratch copy of the tree without the App line (`node_modules/.cache/personal-word-beta/v6/AP-24b-scratch/copy`, built into slot 2's folder; log `node_modules/.cache/personal-word-beta/v6/AP-24b-logs/e2e-2.log`): `expect(locator('.notice')).toContainText("Could not save a snapshot -- ...")` failed, "element(s) not found". 1 failed.
- Same spec on the real tree: passed (`e2e-1.log`).

## Checks
- TSC: no errors.
- UNIT citationStyleSetting + switchMove: 46 passed. GUARDS (nativeControls, testEvidence, productName), RATCHET (fileSize), BUDGET (layoutPrimitives), PINNED (chicagoUnchanged): 8 files, 96 tests passed; `git status --short src/export/__snapshots__` empty.
- E2E slot 2 (ap-switch-move, ap-switch, ap-chicago-lazy, my-settings-rows): 36 passed, 3 skipped (my-settings-rows.spec.ts lines 306, 321, 342: probe and screenshot-only tests that skip by design); log `node_modules/.cache/personal-word-beta/v6/AP-24b-logs/e2e-3.log`.

## Screenshots (looked at, not under docs/)
- `node_modules/.cache/personal-word-beta/v6/AP-24b-out-3/ap-switch-move-a-snapshot--7ceef--Chicago-the-text-unchanged/snapshot-failed-notice-light-1280.png`
- `.../snapshot-failed-notice-dark-1280.png` (same folder). Notice sits bottom right, text on one wrapped line pair, text unchanged and Chicago.

## Mac-only check (HANDTEST/NATIVE)
In the Mac app the failure is a Rust `create_snapshot` error; make it fail (for example a full or read-only disk for the snapshots folder) in a Chicago project with a citation after a full stop, choose Citation style > APA 7: expect the notice above, style still Chicago, text unchanged. Never run in the real app.

## Document lines
docs/limitations.md (APA switching bullet) edited as above; docs/user-guide.md unchanged.
