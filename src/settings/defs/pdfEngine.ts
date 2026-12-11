import { createElement } from "react";
import type { PdfEngine } from "../../export/pdfEngine";
import { PdfEngineControl } from "../../export/PdfEngineControl";
import { defineSetting } from "../store";

// Which PDF exporter Export and Preview PDF use. "classic" is today's exporter and stays the default.
export const pdfEngineSetting = defineSetting<PdfEngine>({
  id: "export.pdfEngine",
  reach: "app",
  default: "classic",
  parse: (raw) => (raw === "classic" || raw === "typst" ? raw : undefined),
  label: "PDF engine",
  tab: "writing",
  group: "Export",
  keywords: ["pdf", "typst", "engine", "export", "arabic", "hebrew"],
  control: {
    kind: "custom",
    render: ({ value, set }) =>
      createElement(PdfEngineControl, { value: value as PdfEngine, set: (next) => set(next) }),
  },
});
