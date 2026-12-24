import { createElement } from "react";
import type { PdfEngine } from "../../export/pdfEngine";
import { PdfEngineControl } from "../../export/PdfEngineControl";
import { capabilities } from "../../web/capabilities";
import { defineSetting } from "../store";

// Which PDF exporter Export and Preview PDF use. Typst is the default on the Mac; a browser always runs Classic.
export const pdfEngineSetting = defineSetting<PdfEngine>({
  id: "export.pdfEngine",
  help: "Which engine makes PDFs for Export and Print. Typst is the default and sets Hebrew and Arabic right to left; Classic is always used in a browser.",
  reach: "app",
  default: "typst",
  parse: (raw) => (raw === "classic" || raw === "typst" ? raw : undefined),
  label: "PDF engine",
  tab: "writing",
  group: "PDF",
  keywords: ["pdf", "typst", "engine", "export", "arabic", "hebrew"],
  available: () => capabilities.pdfEngineChoice(),
  control: {
    kind: "custom",
    render: ({ value, set }) =>
      createElement(PdfEngineControl, { value: value as PdfEngine, set: (next) => set(next) }),
  },
});
