# MY08b -- Looks: day versions, dimmed Theme row, title bar (T420, agent-3f82)

## Built
- src/looks/looks.ts: `Look.darkTokens?` (night version of a base "auto" look; `tokens` is then the day version). `parseLook` validates it. New exports `lookSetsTheme`, `lookWindowTheme`. `applyLook` picks the version from Theme (System = the Mac via matchMedia, repainted when the Mac changes) and sets the Tauri window theme.
- src/looks/builtin.ts: Night and High contrast are now base "auto" with the approved dark colours unchanged in `darkTokens`, plus new day colours in `tokens`. Ids unchanged, so saved look ids work. Paper and Sepia untouched (fixed light).
- src/settings/GeneralSettings.tsx (ThemeSettings) + settings-page.css: under Paper or Sepia the Appearance row is `inert`, `aria-disabled`, 50% opacity, and a status line says the look sets it.
- Day colours (owner check): Night day paper #f4f6fb, page #fff, text #1a1e2a, accent #1f5fc0. High contrast day: black on white, lines black, accent #0040a0.

## Title bar (native)
No Rust change. The app already has `core:window:allow-set-theme` and uses the JS `getCurrentWindow().setTheme`; `applyLook` now calls it with `lookWindowTheme` (fixed look: its mode; two-version look: Theme choice; System: null = macOS decides). No cargo change, so no cargo check needed.
Difference: App.tsx (held by T358) still calls setTheme(appearance.theme) in its own effect. Both are async imports and mine runs later, so mine wins; a clean fix is one line in App.tsx: call `lookWindowTheme(resolveLook(readSetting(lookId)), appearance.theme)` there and re-run when the look changes. Coordinator: do that when T358 is done.
Hand-test (owner, packaged app): 1) Settings > Appearance > Look: Paper. Title bar goes light; set the Mac to dark: it stays light. 2) Look: Night, Theme Dark: dark title bar; Theme Light: light; Theme System: follows the Mac. 3) Look: Default: Theme row works again.

## Evidence
- Fail first: MY08b-failfirst.txt (8 failed | 19 passed before the change).
- After: vitest src/looks = 33 passed (looks.test.ts now 27 tests). Spec tests/my-looks.spec.ts: 23 passed (37.5s), log node_modules/.cache/personal-word-beta/t420-e2e.log.
- Screenshots (1440, light and dark, every look on the writing page; dimmed Theme row for Paper/Sepia light+dark; active row under Night): node_modules/.cache/personal-word-beta/t420-shots/
- `npx tsc -b`: only error is src/export/document/index.ts (not mine). Built with `npx vite build`.
- Existing unit test "applyAppearance applies the chosen look last" changed from Night to Sepia (Night now follows Theme).
