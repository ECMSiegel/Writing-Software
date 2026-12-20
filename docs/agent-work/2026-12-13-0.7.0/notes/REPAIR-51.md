# 51 -- default paragraph direction

CLAIMED, 2026-12-19. The existing ParagraphDirection decoration was absent from the writing editor's extensions. It now runs for ordinary and kept editors, leaving the document schema, saved attributes and export implementations alone. The new WebKit case failed with ltr before the change.

On the rebuilt eb5a5168 app open HT Many, Section 5. Enter one Hebrew paragraph, one Arabic paragraph and one English paragraph. Hebrew and Arabic started at the right edge. English started at the left. The sample was undone. See FIN-5/shots/repairs/release-rtl.png in the v7 cache.
