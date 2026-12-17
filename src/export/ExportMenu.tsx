import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Download } from "lucide-react";
import { Popover, PopoverItem } from "../components/Popover";
import { OverflowTip } from "../components/OverflowTip";
import { Dropdown } from "../components/Dropdown";
import { focusByKey } from "../components/focusByKey";
import { useSetting } from "../settings/store";
import { pdfEngineSetting } from "../settings/defs/pdfEngine";
import { PdfEngineControl } from "./PdfEngineControl";
import { ModalFrame } from "../app/ProjectDialogs";
import { defaultDocumentSettings, type DocumentSettings } from "../research/types";
import { sectionHeadingsOn } from "../research/documentSettingsDefaults";
import "./export-menu.css";
import type { ExportProject } from "./document";
import { CitationCheckPanel } from "../research/CitationCheckPanel";
import type { CitationCheckIssue } from "../research/citationCheck";
import {
  collectAndResolveAssets,
  citationIssuesForExport,
  exportProject,
  exportFormatLabel,
  type ExportFormat,
} from "./exportActions";

const FORMATS: { format: ExportFormat; label: string }[] = [
  { format: "docx", label: "Word (.docx)" },
  { format: "pdf", label: "PDF" },
  { format: "markdown", label: "Markdown" },
  { format: "markdown-bundle", label: "Markdown with images (.zip)" },
  { format: "plain", label: "Plain text" },
];

/** Font size, typed freely (FP44): a whole number from 8 to 36 applies as it is typed; leaving the box
 *  or pressing Return clamps what is there (an empty box keeps the size). */
function FontSizeField({ value, onChange }: { value: number; onChange: (size: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    const n = Math.round(Number(draft));
    const size = draft.trim() === "" || !Number.isFinite(n) ? value : Math.min(36, Math.max(8, n));
    setDraft(String(size));
    if (size !== value) onChange(size);
  };
  return (
    <input
      type="number"
      aria-label="Font size"
      min="8"
      max="36"
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value.trim() !== "" && Number.isInteger(n) && n >= 8 && n <= 36 && n !== value) onChange(n);
      }}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") commit(); }}
    />
  );
}

/** The header's Export menu. `open` is controlled so the Cmd+Shift+E shortcut
 * and the command palette (App.tsx) can open it. */
export function ExportMenu({
  project,
  open,
  onOpenChange,
  onNotice,
  onError,
  onSettingsChange,
  onExportComplete,
  onGoToCitation,
  compact = false,
}: {
  project: ExportProject;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
  onSettingsChange: (patch: Partial<DocumentSettings>) => void;
  onExportComplete: () => Promise<void>;
  onGoToCitation?: (issue: CitationCheckIssue) => void;
  /** WS-7: a narrow top bar shows the icon only; the name is in a tip (on hover and keyboard focus). */
  compact?: boolean;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [pdfEngine, setPdfEngine] = useSetting(pdfEngineSetting);
  const [citationIssues, setCitationIssues] = useState<CitationCheckIssue[]>([]);
  const [pendingFormat, setPendingFormat] = useState<ExportFormat | "preview" | null>(null);
  const [preview, setPreview] = useState("");
  const s = { ...defaultDocumentSettings, ...project.documentSettings };
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  const items = () =>
    [...(menu.current?.querySelectorAll<HTMLElement>("[data-popover-item]") ?? [])].filter(
      (item) => !item.closest(".export-controls"),
    );

  // Opening (click, shortcut or palette) puts focus on the first item.
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => focusByKey(items()[0]));
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const close = (refocus: boolean) => {
    onOpenChange(false);
    if (refocus) button.current?.focus();
  };

  const choose = async (run: () => Promise<void> | void) => {
    close(true);
    if (busy) return;
    setBusy(true);
    try {
      await run();
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const runExport = async (format: ExportFormat | "preview") => {
    if (format === "preview") {
      const assets = await collectAndResolveAssets(project);
      const blob = await (await import("./pdfEngine")).exportPdfChosen(project, undefined, assets);
      setPreview(URL.createObjectURL(blob));
      return;
    }
    const result = await exportProject(project, format);
    onNotice(
      result === "saved"
        ? `${exportFormatLabel[format]} exported.`
        : "Export canceled.",
    );
  };

  const chooseExport = async (format: ExportFormat | "preview") => {
    const issues = citationIssuesForExport(project);
    if (issues.length) {
      setPendingFormat(format);
      setCitationIssues(issues);
      return;
    }
    await runExport(format);
  };

  const exportAnyway = async () => {
    if (!pendingFormat) return;
    const format = pendingFormat;
    setPendingFormat(null);
    setCitationIssues([]);
    setBusy(true);
    try {
      await runExport(format);
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Inside the number box or a dropdown the keys belong to that control; only Escape closes.
    const inControl = (event.target as HTMLElement).closest(".export-controls");
    if (event.key === "Tab") {
      // One ring: the five controls, then the export rows; Tab wraps at both ends and the popover stays open.
      const ring = [
        ...(menu.current?.querySelectorAll<HTMLElement>(
          ".export-controls input, .export-controls button",
        ) ?? []),
        ...items(),
      ];
      if (!ring.length) return;
      // An open Line spacing list holds the focus itself (beside its button, not inside it): it counts as that button's stop.
      const active = document.activeElement?.closest(".dropdown")?.querySelector(".dropdown-button") ?? document.activeElement;
      const at = ring.findIndex((el) => el === active || el.contains(active));
      const to = event.shiftKey ? (at <= 0 ? ring.length - 1 : at - 1) : (at + 1) % ring.length;
      event.preventDefault();
      focusByKey(ring[to]);
      return;
    }
    if (inControl && event.key !== "Escape") return;
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (event.key === "ArrowDown") next = (at + 1) % list.length;
    else if (event.key === "ArrowUp") next = (at <= 0 ? list.length : at) - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = list.length - 1;
    else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    if (next === null) return;
    event.preventDefault();
    focusByKey(list[next]);
  };

  return (
    <span style={{ position: "relative", display: "inline-flex" }}>
      <OverflowTip label="Export (⇧⌘E)" always={compact}>
        <button
          ref={button}
          type="button"
          className="export-menu-button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label="Export"
          title={compact ? undefined : "Export (⇧⌘E)"}
          onClick={() => onOpenChange(!open)}
        >
          <Download size={16} aria-hidden="true" /> {compact ? <span className="visually-hidden">Export</span> : "Export"}
        </button>
      </OverflowTip>
      <Popover
        open={open}
        anchor={button}
        align="end"
        className="export-menu menu"
        role="menu"
        label="Export"
        tabIndex={-1}
        ref={menu}
        onDismiss={() => onOpenChange(false)}
        onKeyDown={onKeyDown}
      >
          <div className="export-controls panel">
            <label className="row">
              <span className="row-label">Font size</span>
              <span className="row-trail">
                <FontSizeField value={s.fontSize} onChange={(fontSize) => onSettingsChange({ fontSize })} />
              </span>
            </label>
            <div className="row">
              <span className="row-label">Line spacing</span>
              <span className="row-trail">
                <Dropdown
                  label="Line spacing"
                  width={112}
                  value={String(s.lineSpacing)}
                  onChange={(value) => onSettingsChange({ lineSpacing: Number(value) })}
                  options={[
                    { value: "1", label: "Single" },
                    { value: "1.5", label: "1.5" },
                    { value: "2", label: "Double" },
                  ]}
                />
              </span>
            </div>
            <label className="row settings-check cluster gap-2">
              <input
                type="checkbox"
                checked={s.firstLineIndent}
                onChange={(e) => onSettingsChange({ firstLineIndent: e.target.checked })}
              />
              <span className="row-label">First-line indent</span>
            </label>
            <label className="row settings-check cluster gap-2">
              <input
                type="checkbox"
                checked={s.bibliography}
                onChange={(e) => onSettingsChange({ bibliography: e.target.checked })}
              />
              <span className="row-label">Include bibliography</span>
            </label>
            <label className="row settings-check cluster gap-2">
              <input
                type="checkbox"
                checked={sectionHeadingsOn(s)}
                onChange={(e) => onSettingsChange({ sectionHeadings: e.target.checked })}
              />
              <span className="row-label">Section headings</span>
            </label>
            <div className="row">
              <span className="row-label">PDF engine</span>
              <span className="row-trail">
                <PdfEngineControl value={pdfEngine} set={setPdfEngine} width={112} />
              </span>
            </div>
          </div>
          <div role="separator" className="menu-rule" />
          {FORMATS.map(({ format, label }) => (
            <PopoverItem
              key={format}
              role="menuitem"
              onClick={() =>
                void choose(async () => {
                  await chooseExport(format);
                })
              }
            >
              {label}
            </PopoverItem>
          ))}
          <div role="separator" className="menu-rule" />
          <PopoverItem
            role="menuitem"
            onClick={() => void choose(() => chooseExport("preview"))}
          >
            Preview PDF
          </PopoverItem>
          <div role="separator" className="menu-rule" />
          <PopoverItem
            role="menuitem"
            onClick={() => void choose(onExportComplete)}
          >
            Complete project (.json)
          </PopoverItem>
      </Popover>
      {citationIssues.length > 0 && pendingFormat && (
        <CitationCheckPanel
          issues={citationIssues}
          onGo={onGoToCitation ? (issue) => {
            setPendingFormat(null);
            setCitationIssues([]);
            onGoToCitation(issue);
          } : undefined}
          onExportAnyway={() => void exportAnyway()}
          onCancel={() => {
            setPendingFormat(null);
            setCitationIssues([]);
          }}
        />
      )}
      {preview && (
        <ModalFrame title="PDF preview" size="wide" onCancel={() => setPreview("")}>
          <iframe className="export-preview" title="PDF export preview" src={preview} />
        </ModalFrame>
      )}
    </span>
  );
}
