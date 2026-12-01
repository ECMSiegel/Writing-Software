# Make it yours -- board map
Coordinator: agent-2c8c. Plan: PLAN.md (APPROVED 2026-12-01).

| Plan task | Board | Wave | Model | Waits for |
|---|---|---|---|---|
| MY01 Record the baseline and write the rules down | T347 | 0 | Sonnet | - |
| MY02 Add the new optional fields | T348 | 0 | Haiku | T347 MY01 |
| MY03 Build the settings list and move Settings out of App | T349 | 0 | Sonnet | T348 MY02 |
| MY04 Build the properties model for the Projects page | T350 | 0 | Sonnet | T348 MY02 |
| MY05 Cut the export code along its seams | T351 | 0 | Sonnet | T348 MY02 |
| MY06 Lay the native seams | T352 | 0 | Sonnet | T348 MY02 |
| MY07 Build the actions list and make every surface read it | T353 | 0 | Sonnet | T349 MY03 |
| MY08 Build looks | T354 | 0 | Sonnet | T349 MY03 |
| MY09 Turn Settings into tabs | T355 | 0 | Sonnet | T353 MY07 |
| MY10 Move the toolbar's groups into their own files | T356 | 0 | Sonnet | T353 MY07 |
| GATE0 Wave 0 gate: full checks, budget compare, local commit | T357 | 0 | orchestrator | T347 MY01, T348 MY02, T349 MY03, T350 MY04, T351 MY05, T352 MY06, T353 MY07, T354 MY08, T355 MY09, T356 MY10 |
| MY11 Undo for deletes and layout changes | T358 | 1 | Sonnet | T357 GATE0 |
| MY12 A toolbar you can rearrange, hide, or replace with a selection bar | T359 | 1 | Sonnet | T357 GATE0 |
| MY13 Reorder the bottom sidebar rows by drag | T360 | 1 | Sonnet | T357 GATE0 |
| MY14 Your own columns on the Projects page | T361 | 1 | Sonnet | T357 GATE0, T350 MY04 |
| MY15 Change the key for any action; save and load key sets | T362 | 1 | Sonnet | T357 GATE0 |
| MY16 A real Mac menu bar | T363 | 1 | Sonnet | T357 GATE0 |
| MY17 Accent, page and desk colour, text size, density, own header colours | T364 | 1 | Sonnet | T357 GATE0, T354 MY08 |
| MY18 Save a setup; defaults for new projects; share looks and templates | T365 | 1 | Sonnet | T357 GATE0, T354 MY08 |
| MY19 A switch for smart quotes and dashes | T366 | 1 | Haiku | T357 GATE0 |
| MY20 Trash | T367 | 1 | Sonnet | T357 GATE0 |
| MY21 Duplicate a project or a section | T368 | 1 | Sonnet | T357 GATE0 |
| MY22 Search inside every project | T369 | 1 | Sonnet | T357 GATE0 |
| MY23 Peek at a project | T370 | 1 | Sonnet | T357 GATE0 |
| MY24 Alignment buttons, highlighter, text colour | T371 | 1 | Sonnet | T357 GATE0 |
| MY25 Headings list and table of contents | T372 | 1 | Sonnet | T357 GATE0 |
| MY26 Four margins and six paper sizes | T373 | 1 | Sonnet | T357 GATE0, T371 MY24 |
| MY27 Endnotes and note numbering that restarts | T374 | 1 | Sonnet | T357 GATE0 |
| MY28 Tables: merged cells, column widths, repeated header row | T375 | 1 | Sonnet | T357 GATE0 |
| MY29 Images: resize and captions | T376 | 1 | Sonnet | T357 GATE0 |
| MY30 Any installed font; "on screen" and "exported" looks named | T377 | 1 | Sonnet | T357 GATE0, T371 MY24, T373 MY26 |
| MY31 Paragraph look and hyphenation in exports | T378 | 1 | Haiku | T357 GATE0, T371 MY24, T373 MY26 |
| MY32 Automatic backups to a folder you choose, with a readable copy | T379 | 1 | Sonnet | T357 GATE0 |
| MY33 Keep a copy of a cited web page | T380 | 1 | Sonnet | T357 GATE0 |
| MY34 Citation check before export | T381 | 1 | Sonnet | T357 GATE0 |
| MY35 Import RIS and EndNote files; read a PDF's own details | T382 | 1 | Sonnet | T357 GATE0 |
| MY36 Sources from the other projects in this folder | T383 | 1 | Sonnet | T357 GATE0 |
| MY37 Check for updates; what's new | T384 | 1 | Sonnet | T357 GATE0 |
| MY38 Dock icon colour variants | T385 | 1 | Sonnet | T357 GATE0 |
| MY39 Focus mode options | T386 | 1 | Sonnet | T357 GATE0 |
| MY40 Prose check options that are remembered | T387 | 1 | Sonnet | T357 GATE0, T386 MY39 |
| MY41 Split a section at the cursor; merge with the next | T388 | 1 | Sonnet | T357 GATE0 |
| MY42 Links that open a project or a section | T389 | 1 | Sonnet | T357 GATE0 |
| MY43 Storage health facts | T390 | 1 | Haiku | T357 GATE0 |
| MY44a Small written defects, research | T391 | 1 | Haiku | T357 GATE0 |
| MY44b Small written defects, editor | T392 | 1 | Haiku | T357 GATE0 |
| MY44c Small written defects, saving | T393 | 1 | Haiku | T357 GATE0 |
| MY44d Small written defects, shell | T394 | 1 | Haiku | T357 GATE0 |
| GATE1 Wave 1 gate: full checks, budget compare, local commit | T395 | 1 | orchestrator | T358 MY11, T359 MY12, T360 MY13, T361 MY14, T362 MY15, T363 MY16, T364 MY17, T365 MY18, T366 MY19, T367 MY20, T368 MY21, T369 MY22, T370 MY23, T371 MY24, T372 MY25, T373 MY26, T374 MY27, T375 MY28, T376 MY29, T377 MY30, T378 MY31, T379 MY32, T380 MY33, T381 MY34, T382 MY35, T383 MY36, T384 MY37, T385 MY38, T386 MY39, T387 MY40, T388 MY41, T389 MY42, T390 MY43, T391 MY44a, T392 MY44b, T393 MY44c, T394 MY44d |
| MY45 History in its own file, with a time slider | T396 | 2 | Sonnet | T395 GATE1, T358 MY11 |
| MY46 Find and replace in a section | T397 | 2 | Sonnet | T395 GATE1, T359 MY12 |
| MY47 Select several sidebar rows | T398 | 2 | Sonnet | T395 GATE1, T360 MY13 |
| MY48 Put Trash, search results and peek on the Projects page | T399 | 2 | Sonnet | T395 GATE1, T361 MY14, T367 MY20, T369 MY22, T370 MY23 |
| MY49 Put the research additions in the research panel | T400 | 2 | Sonnet | T395 GATE1, T380 MY33, T381 MY34, T382 MY35, T383 MY36 |
| MY50 Bring Read, Markdown, plain text and Word import up to date | T401 | 2 | Sonnet | T395 GATE1, T371 MY24, T372 MY25, T374 MY27, T375 MY28, T376 MY29 |
| MY51 Page footer text, "page X of Y", roman numerals | T402 | 2 | Sonnet | T395 GATE1, T372 MY25, T373 MY26, T378 MY31 |
| MY52 Long footnotes continue onto the next PDF page | T403 | 2 | Sonnet | T395 GATE1, T374 MY27 |
| MY53 Language views | T404 | 2 | Sonnet | T395 GATE1, T387 MY40 |
| MY54 Open Recent, recent projects on the Dock icon, window position | T405 | 2 | Sonnet | T395 GATE1, T363 MY16 |
| GATE2 Wave 2 gate: full checks, budget compare, local commit | T406 | 2 | orchestrator | T396 MY45, T397 MY46, T398 MY47, T399 MY48, T400 MY49, T401 MY50, T402 MY51, T403 MY52, T404 MY53, T405 MY54 |
| MY55 Footer of your choice, health popover, start where you stopped | T407 | 3 | Sonnet | T406 GATE2, T390 MY43, T396 MY45 |
| MY56 The writing surface: caret, selection, current line, line length, paragraph look | T408 | 3 | Sonnet | T406 GATE2, T386 MY39, T397 MY46 |
| MY57 Find and replace across the project | T409 | 3 | Sonnet | T406 GATE2, T397 MY46, T398 MY47 |
| MY58 Select several rows on the Projects page | T410 | 3 | Sonnet | T406 GATE2, T399 MY48 |
| GATE3 Wave 3 gate: full checks, budget compare, local commit | T411 | 3 | orchestrator | T407 MY55, T408 MY56, T409 MY57, T410 MY58 |
| MY59 A third pane | T412 | 4 | Sonnet | T411 GATE3, T407 MY55 |
| MY60 Documents | T413 | 4 | Haiku | T411 GATE3, T412 MY59 |
| MY61 Prove it, rebuild, hand over | T414 | 4 | orchestrator with one Opus reviewer | T411 GATE3, T412 MY59, T413 MY60 |
