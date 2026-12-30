import type { LookSurface } from "../../tests/look-surfaces/types";
import { openPrint, pressPrint } from "../print-page";

const DIALOG = "[role=dialog].dialog-preview";

const surfaces: LookSurface[] = [
  {
    name: "web-print",
    // With print() refused, so that the sentence is on screen too.
    async open(page) {
      await openPrint(page);
      await pressPrint(page, true);
    },
    checks: [
      { kind: "edge", side: "left", of: "box", items: [`${DIALOG} .dialog-head > h2`, `${DIALOG} > iframe`, `${DIALOG} > .dialog-result`] },
      // The X stands in the corner, on the lines the line-up check names (tests-web/line-up.spec.ts).
      { kind: "centre", items: [`${DIALOG} .dialog-head > h2`, `${DIALOG} .dialog-aside > button`] },
      { kind: "apart", items: [`${DIALOG} .dialog-head`, `${DIALOG} > iframe`, `${DIALOG} > .dialog-result`] },
      { kind: "inside", items: [`${DIALOG} .dialog-head > h2`, `${DIALOG} .dialog-aside > button`, `${DIALOG} > .dialog-close`, `${DIALOG} > iframe`, `${DIALOG} > .dialog-result`] },
    ],
  },
];

export default surfaces;
