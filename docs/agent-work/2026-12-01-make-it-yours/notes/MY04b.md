# MY04b (T415): w9-projects-page.spec:94 after the properties model

Choice (b): writeLibraryPreferences omits columnWidths, dateStyle and filters while each equals its default. Why: PLAN rule 1 'Defaults equal today' and MY04 'Stop and ask if a change would alter how a file without the new fields is written'. Reading is unchanged (defaults still supplied). Spec untouched.
Unit: the 'writes JSON' test now expects the three fields absent; new tests: old-shape file re-serialises byte-identical; each of the three round-trips once non-default.

## Fail-first (before the fix, spec :94)
```
18-
19-
20:  1) tests/w9-projects-page.spec.ts:94:1 › sort and direction survive a reload ─────────────────────
21-
22-    Error: expect(received).toEqual(expected) // deep equality
23-
24-    - Expected  - 0
25-    + Received  + 3
26-
27-      Object {
28-    +   "columnWidths": Object {},
29-        "columns": Array [
30-          "edited",
31-          "words",
32-          "sections",
33-          "added",
34-        ],
35-    +   "dateStyle": "exact",
36-        "fallbackSort": "edited",
37-    +   "filters": Object {},
38-        "foldersFirst": true,
39-        "reverse": true,
40-        "sort": "name",
41-      }
42-
```

## After the fix
tsc clean; vitest src/library + libraryPreferences: 116 passed; npm test: 1554 passed (108 files); e2e (5 specs, serial lock): 81 passed, 5 skipped, 0 failed (spec :94 passes).
