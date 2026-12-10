# CH-Z1 -- A distinct message when Zotero is not running or its local API is off (T608, wk-ED-1)

## What changed
`src-tauri/src/zotero.rs` only:
- New private `fn zotero_failure_text(error: &ureq::Error) -> String`, used by `fetch_zotero` in place of the old two-arm `match` on the error. A private helper `connection_refused` walks the error's source chain for an OS "connection refused" (ureq 2.12.1 wraps the connect error as `ConnectionFailed` with the `io::Error` as source, `ureq-2.12.1/src/stream.rs:426`).
- Texts: refused -> "Zotero is not running. Open Zotero, then try again."; HTTP 403 or 404 -> "Zotero is running but its local API is off. In Zotero, enable the local API in Settings > Advanced, then try again."; any other status -> "Zotero answered with HTTP {code}" (unchanged); any other transport failure -> the old "Could not reach Zotero on 127.0.0.1:23119 ({e}). Make sure Zotero is running.".
- Four new tests in the existing test module (no real Zotero is contacted: a freed loopback port, a local server that never answers, and hand-built `ureq::Response` values): `a_403_or_404_says_the_local_api_is_off`, `any_other_status_keeps_the_http_text`, `a_refused_connection_says_zotero_is_not_running` (also through `fetch_zotero`), `other_transport_failures_keep_the_could_not_reach_text`.
- No TypeScript reads these strings (grep of `src/` and `tests/`): nothing else needed changing.

## Fail-first
Tests added first; `cargo test` (log `node_modules/.cache/personal-word-beta/v6/CH-Z1-logs/fail-first.log`):
```
error[E0432]: unresolved import `super::zotero_failure_text`
 no `zotero_failure_text` in `zotero`
error: could not compile `folio` (lib test) due to 1 previous error
```

## Check output (CARGO, `pass.log`)
`test result: ok. 156 passed; 0 failed; 2 ignored` (baseline 152 + 4 new). All four new tests `ok`. One compiler warning, `function health_of is never used` in `src/health.rs`, is not mine (not touched).

## Mac-only check
With the real app and a real Zotero: (1) quit Zotero, press the Zotero refresh/import in the Research panel -> should read "Zotero is not running. Open Zotero, then try again."; (2) open Zotero with "Allow other applications on this computer to communicate with Zotero" off -> refresh should read "Zotero is running but its local API is off. ... Settings > Advanced ...". Not run here (faked replies only). Unknown: whether a real Zotero with the API off answers 403 or 404 (the card's assumption: either gives the same text).

## Document lines
`docs/user-guide.md` (Zotero section): "If Zotero is closed the app says 'Zotero is not running'. If it says the local API is off, open Zotero > Settings > Advanced and turn on the option that lets other applications on this computer talk to Zotero."
