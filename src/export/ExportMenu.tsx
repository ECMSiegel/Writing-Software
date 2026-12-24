import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Download } from "lucide-react";
import { Popover, PopoverItem } from "../components/Popover";
import { OverflowTip } from "../components/OverflowTip";
import { CheckboxListRow } from "../components/CheckboxListRow";
import { focusByKey } from "../components/focusByKey";
import { keepKeyFromText } from "../components/keepKeyFromText";
import { ModalFrame } from "../app/ProjectDialogs";
import type { DocumentSettings } from "../research/types";
import { exportMenuRows, type ExportRow } from "./exportRows";
import { getAction, hintFor } from "../actions/registry";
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
}: {
  project: ExportProject;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
  onSettingsChange: (patch: Partial<DocumentSettings>) => void;
  onExportComplete: () => Promise<void>;
  onGoToCitation?: (issue: CitationCheckIssue) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [citationIssues, setCitationIssues] = useState<CitationCheckIssue[]>([]);
  const [pendingFormat, setPendingFormat] = useState<ExportFormat | "preview" | null>(null);
  const [preview, setPreview] = useState("");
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
    // On a tick the keys belong to the tick; only Escape closes.
    const inControl = (event.target as HTMLElement).closest(".export-controls");
    if (event.key === "Tab") {
      // One ring: the ticks (a greyed one by its row), then the export rows; Tab wraps and the popover stays open.
      const ring = [
        ...(menu.current?.querySelectorAll<HTMLElement>(
          '.export-controls input:not(:disabled), .export-controls [tabindex="0"]',
        ) ?? []),
        ...items(),
      ];
      if (!ring.length) return;
      const at = ring.indexOf(document.activeElement as HTMLElement);
      const to = event.shiftKey ? (at <= 0 ? ring.length - 1 : at - 1) : (at + 1) % ring.length;
      event.preventDefault();
      focusByKey(ring[to]);
      return;
    }
    if (inControl && event.key !== "Escape") {
      // A greyed tick's row is a Tab stop but no control: there Enter and Space would only reach the text behind.
      if ((event.key === "Enter" || event.key === " ") && !(event.target instanceof HTMLInputElement)) event.preventDefault();
      return keepKeyFromText(event);
    }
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
    if (next === null) return keepKeyFromText(event);
    event.preventDefault();
    focusByKey(list[next]);
  };

  const rows = exportMenuRows(project);
  const hint = hintFor("exportDocument");

  // A tick that greys or wakes is drawn anew, so a focus on it falls to the page, where the box hears no key and the
  // words behind would get it. The box takes it back then, and only then: `focusWasIn` is read before the page changes.
  const greyed = rows.map((row) => row.kind === "tick" && row.reason).join();
  const focusWasIn = menu.current?.contains(document.activeElement);
  useLayoutEffect(() => {
    if (focusWasIn && document.activeElement === document.body) menu.current?.focus();
  }, [greyed]);

  const run = (id: Extract<ExportRow, { kind: "action" }>["id"]) =>
    void choose(id === "complete" ? onExportComplete : () => chooseExport(id));

  const tick = (row: Extract<ExportRow, { kind: "tick" }>) => {
    const box = (
      <CheckboxListRow
        grip="none"
        label={row.label}
        checked={row.checked}
        disabled={row.reason !== null}
        onChange={(on) => onSettingsChange(row.key === "toc" ? { toc: on } : { bibliography: on })}
        rowProps={{ role: "group", "aria-label": row.label, tabIndex: row.reason ? 0 : undefined }}
      />
    );
    if (!row.reason) return <Fragment key={row.key}>{box}</Fragment>;
    // A greyed box takes no focus: its row does, and the tip on the div around it says why.
    return (
      <OverflowTip key={row.key} label={row.reason} always>
        <div>{box}</div>
      </OverflowTip>
    );
  };

  return (
    <span style={{ position: "relative", display: "inline-flex" }}>
      <OverflowTip label={(getAction("exportDocument")?.label ?? "") + (hint ? ` (${hint})` : "")} always closed={open}>
        <button
          ref={button}
          type="button"
          className="export-menu-button icon-button slot icon-grow"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label="Export"
          onClick={() => onOpenChange(!open)}
        >
          <Download size={16} aria-hidden="true" />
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
          <div role="group" aria-label="Include" className="export-controls stack gap-0 tick-inset">
            {rows.map((row) => row.kind === "tick" && tick(row))}
          </div>
          {rows.map((row, i) => {
            if (row.kind === "rule") return <div key={i} role="separator" className="menu-rule" />;
            if (row.kind !== "action") return null;
            return (
              <PopoverItem key={row.id} role="menuitem" aria-label={row.ariaLabel} onClick={() => run(row.id)}>
                {row.label}
              </PopoverItem>
            );
          })}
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
