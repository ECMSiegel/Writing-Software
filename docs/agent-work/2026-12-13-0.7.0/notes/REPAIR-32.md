# 32 and 93 -- More and the Appearance controls

CLAIMED, 2026-12-19. Before the fix WebKit measured 12 px of overflow on Page header text and 83.625 px on Caret colour. Making all of More wider broke access to unrelated actions. Sizing only the inner panel then clipped controls by 46 px. The final rule expands the outer menu only while the Page setup panel is inside it. The colour row now reserves the 300 px control width.

On eb5a5168, open More formatting > Page setup at 850 x 600. Page header text, its field, the export help and the checkboxes were whole with both System and Futura. In Settings > Appearance at 1240 x 840, native frames showed all five colour controls and Look at a common x and 300 x 32 px. The previous Mac pass checked those sizes at 850 x 600 too. See system850-release.png and futura850-release.png in the v7 FIN-5/shots/repairs folder. Only the supplied cases are covered. Full font, appearance and palette combinations are not claimed.

WebKit panel overflow test went from 46 px to passing. Chromium passed 11 targeted panel cases on the final source. The four More regressions from the initial full run passed on the final serial retry as well.
