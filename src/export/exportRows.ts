import { CARRY_LABEL } from "../carry/manifest";
import { contentsOf } from "../organization/contents";
import { showBibliography } from "../research/showBibliography";
import { defaultDocumentSettings } from "../research/types";
import type { ExportProject } from "./document";
import type { ExportFormat } from "./exportActions";

export type ExportRow =
  /** `reason`: why the box cannot be ticked now, or null. It is ticked from what the project stores either way. */
  | { kind: "tick"; key: "toc" | "bibliography"; label: string; checked: boolean; reason: string | null }
  | { kind: "rule" }
  | { kind: "action"; id: "preview" | ExportFormat | "complete"; label: string; ariaLabel?: string };

/** The Export box, top to bottom. */
export function exportMenuRows(project: ExportProject): ExportRow[] {
  return [
    {
      kind: "tick",
      key: "toc",
      label: "Contents",
      checked: project.documentSettings?.toc === true,
      reason: contentsOf(project).length ? null : "No headings yet",
    },
    {
      kind: "tick",
      key: "bibliography",
      label: "Bibliography",
      checked: project.documentSettings?.bibliography ?? defaultDocumentSettings.bibliography,
      reason: showBibliography(project) ? null : "No sources yet",
    },
    { kind: "rule" },
    { kind: "action", id: "preview", label: "Preview the PDF...", ariaLabel: "Preview PDF" },
    { kind: "rule" },
    { kind: "action", id: "pdf", label: "PDF" },
    { kind: "action", id: "docx", label: "Word (.docx)" },
    { kind: "action", id: "markdown", label: "Markdown" },
    { kind: "action", id: "markdown-bundle", label: "Markdown with images (.zip)" },
    { kind: "action", id: "plain", label: "Plain text" },
    { kind: "rule" },
    { kind: "action", id: "complete", label: CARRY_LABEL },
  ];
}
