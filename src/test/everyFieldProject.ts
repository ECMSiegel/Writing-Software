import type { Project } from "../model";
import type { Source } from "../research/types";

/** `base` with a value in every optional field of a project and `source` as its one source, for round trips. */
export function everyFieldProject(base: Project, source: Source): Project {
  return {
    ...base,
    settings: { theme: "quiet", count: 3, nested: { on: true } },
    bottomOrder: ["research", "history"],
    pageLayout: { mode: "pages", paper: "legal", margin: 96, zoom: 100, margins: { top: 96, right: 96, bottom: 96, left: 96 }, lineLength: 640 },
    documentSettings: {
      font: "Georgia",
      margins: { top: 1, right: 1, bottom: 1, left: 1 },
      pageFooterText: "Short title",
      pageNumberStyle: "n-of-total",
      frontMatterEnd: base.order[0],
      notes: "end",
      noteNumbering: "per-section",
      toc: true,
      hyphenate: false,
      paragraphLook: "space",
    },
    research: { ...base.research!, sources: [source] },
  };
}
