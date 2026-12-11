# GATE-3a (T782) -- tests/my-updates.spec.ts follows the app version

Changed (spec only): VERSION read once from package.json; NEWER = next minor (0.7.0) for the mocked release; dialog names, lastSeenVersion, "## <version>" stand-in use VERSION. Text assertions that quoted the 0.5.0 section ("Personal Word is now Writing Software...", "Final polish (2026-12-06") now quote the 0.6.0 section ("A project can use APA 7 instead of Chicago", "The APA work changes nothing in a Chicago project's exports"). The Highlights stand-in test renames the shipped "### Highlights" to "### Summary" first, since 0.6.0 now has its own block.

Fail-first: GATE-3-logs/e2e.log, lines 1257, 1262, 1267, 1272: my-updates.spec.ts:7, :62, :112, :148 failed (all six per the card) on the unchanged spec.
Checks (CLAIMED): E2E 6 passed 1 skipped (shots test); --repeat-each 3: 18 passed 3 skipped; tsc -b clean; GUARDS 33 passed. Logs: v6/GATE-3a-logs/.
Mac-only check: none (browser preview only).
Document lines: none.
