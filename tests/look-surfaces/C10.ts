// C10: the Comments row with its count.
import { seedComments } from "../helpers/commentFixtures";
import { showTuckedSidebar } from "../helpers/settings";
import type { LookSurface } from "./types";

const COMMENTS = '.sidebar-bottom-groups [data-group="comments"]';

const surfaces: LookSurface[] = [
  {
    name: "comments-row",
    async open(page) {
      await seedComments(page);
      await showTuckedSidebar(page);
    },
    checks: [
      // The label on the bottom rows' left edge, the count on the right edge where their dividers end.
      { kind: "edge", side: "left", of: "ink", items: [
        `${COMMENTS} .group-title > svg`,
        '.sidebar-bottom-groups [data-group="read"] .group-title > svg',
        '.sidebar-bottom-groups [data-group="history"] .group-title > svg',
      ] },
      { kind: "edge", side: "right", of: "box", items: [
        `${COMMENTS} .row-value`, '.sidebar-bottom-groups [data-group="read"]', '.sidebar-bottom-groups [data-group="history"]',
      ] },
      { kind: "rows", height: "control", items: [`${COMMENTS} .group-heading`, '.sidebar-bottom-groups [data-group="history"] .group-heading'] },
      { kind: "apart", items: [`${COMMENTS} .group-title`, `${COMMENTS} .row-value`] },
      { kind: "inside", items: [`${COMMENTS} .group-title`, `${COMMENTS} .row-value`] },
    ],
  },
];

export default surfaces;
