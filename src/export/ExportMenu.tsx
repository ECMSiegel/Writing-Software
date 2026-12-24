import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { Download } from "lucide-react";
import { Popover, PopoverItem } from "../components/Popover";
import { OverflowTip } from "../components/OverflowTip";
import { CheckboxListRow } from "../components/CheckboxListRow";
import { focusByKey } from "../components/focusByKey";
import { keepKeyFromText } from "../components/keepKeyFromText";
import type { DocumentSettings } from "../research/types";
import { exportMenuRows, type ExportRow } from "./exportRows";
import { getAction, hintFor } from "../actions/registry";
import "./export-menu.css";
import { safeFilename, type ExportProject } from "./document";
import { PdfPreviewWindow, type PdfPreviewWindowProps } from "./PdfPreviewWindow";
import { previewMessage, savePreviewed } from "./savePreview";
import { printedNumber } from "./pageLabel";
import { projectLayout } from "../layoutTraits";
import { exportSettings } from "../research/documentSettingsDefaults";
import { isDocumentSetupOpen, requestDocumentSetup } from "../app/useDocumentSetup";
import { working } from "../app/atWork";
import { saveFile } from "../native/saveFile";
import { insetFromBox, play } from "../motion";
import { animatesNow } from "../inputMode";
import { CitationCheckPanel } from "../research/CitationCheckPanel";
import type { CitationCheckIssue } from "../research/citationCheck";
import {
  citationIssuesForExport,
  exportProject,
  exportFormatLabel,
  type ExportFormat,
} from "./exportActions";

/** An open PDF preview. `made` is the project its pages were built from; `controller` names this one opening. */
type Preview = Pick<PdfPreviewWindowProps, "status" | "bytes" | "error"> & {
  made: ExportProject;
  controller: AbortController;
  frontPages: number | null;
  /** The last thing that happened in the window. */
  last: string | null;
};

const noNumber = () => null;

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
  const [preview, setPreview] = useState<Preview | null>(null);
  const root = useRef<HTMLSpanElement>(null);
  const job = useRef<AbortController | null>(null);
  const saving = useRef(false);
  /** The page's caret or selection, held while the window is up. */
  const caret = useRef<Range | null>(null);
  /** Where the Export box stood: the preview window grows from there and goes back. */
  const origin = useRef<DOMRect | null>(null);

  // Stops the work and lets go of the pages. It writes nothing.
  const dropPreview = () => {
    job.current?.abort();
    job.current = null;
    setPreview(null);
  };
  useEffect(() => dropPreview, [project.id]);
  const closePreview = () => {
    flushSync(dropPreview);
    const held = caret.current;
    if (held?.startContainer.isConnected) {
      document.getSelection()?.removeAllRanges();
      document.getSelection()?.addRange(held);
    }
    button.current?.focus(); // after the range: WebKit gives the keyboard to the writing a range is put in
  };

  const showPreview = () => {
    const controller = new AbortController();
    job.current = controller;
    const made = project;
    // WebKit types wherever the page's caret stands, whatever has the keyboard: it leaves the writing for now.
    const selection = document.getSelection();
    caret.current = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    selection?.removeAllRanges();
    setPreview({ made, controller, status: "making", bytes: null, frontPages: null, error: null, last: null });
  };

  // Not awaited: a build can only be dropped, and the box must not stay busy for one.
  const build = ({ made, controller }: Preview) => {
    const answer = (patch: Partial<Preview>) => {
      if (!controller.signal.aborted) setPreview((p) => (p?.controller === controller ? { ...p, ...patch } : p));
    };
    void import("./pdfPreview")
      .then(({ makePdfPreview }) => makePdfPreview(made, { signal: controller.signal }))
      .then(
        ({ bytes, frontPages }) => answer({ status: "ready", bytes, frontPages }),
        (e) => answer({ status: "error", error: e instanceof Error ? e.message : String(e) }),
      );
  };

  const windowBox = () => root.current?.querySelector<HTMLElement>(".dialog-preview") ?? null;
  /** The window clipped to the Export box, when this change may move at all. */
  const asExportBox = (el: Element): Keyframe | null => {
    const from = origin.current;
    if (!from || !animatesNow()) return null;
    const at = el.getBoundingClientRect();
    return { clipPath: insetFromBox({ x: from.x - at.x, y: from.y - at.y, w: from.width, h: from.height }), opacity: 0 };
  };

  // The window grows first and is built after: the build holds the page, and would leave it half grown.
  useLayoutEffect(() => {
    if (!preview) return;
    const el = windowBox();
    const small = el && asExportBox(el);
    const grow = el && small ? play(el, [small, { clipPath: "inset(0)", opacity: 1 }], { speed: "base", easing: "out" }) : null;
    if (grow) void grow.finished.then(() => build(preview), () => {});
    else build(preview);
  }, [preview?.controller]);

  const back = () => {
    const controller = job.current;
    if (!controller || controller.signal.aborted) return;
    controller.abort();
    const done = () => {
      if (job.current !== controller) return;
      closePreview();
      onOpenChange(true);
    };
    const el = windowBox();
    const small = el && asExportBox(el);
    // From where it is: it may still be growing.
    const now = el && getComputedStyle(el);
    const whole = now && { clipPath: now.clipPath === "none" ? "inset(0)" : now.clipPath, opacity: now.opacity };
    const leave = el && small && whole ? play(el, [whole, small], { speed: "fast", easing: "in", fill: "forwards" }) : null;
    if (leave) void leave.finished.then(done, done);
    else done();
  };

  const savePdf = async () => {
    if (!preview?.bytes || preview.controller.signal.aborted || saving.current) return;
    const { controller, bytes, made } = preview;
    saving.current = true;
    const answer = await working(() => savePreviewed({ bytes, name: `${safeFilename(made.title)}.pdf`, save: saveFile }));
    saving.current = false;
    if (answer.close && job.current === controller) closePreview();
    if (answer.notice) onNotice(answer.notice);
    else setPreview((p) => (p?.controller === controller ? { ...p, last: answer.message } : p));
  };

  // The pages' numbers come from the project the pages were made from, not from the one on screen now.
  const printed = useMemo(() => {
    const made = preview?.made;
    const front = preview?.frontPages;
    if (!made || front === null || front === undefined) return noNumber;
    const settings = exportSettings(made.documentSettings);
    const layout = projectLayout(made);
    return (index: number) => printedNumber(settings, layout, index, front);
  }, [preview?.made, preview?.frontPages]);

  // Document setup asked for from outside the window (the Mac's menu bar) takes the page: the window goes.
  const setupOpen = isDocumentSetupOpen();
  const setupWas = useRef(setupOpen);
  useEffect(() => {
    if (setupOpen && !setupWas.current && preview) dropPreview();
    setupWas.current = setupOpen;
  }, [setupOpen]);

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
    if (format === "preview") return showPreview();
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

  const run = (id: Extract<ExportRow, { kind: "action" }>["id"]) => {
    if (id === "preview") origin.current = menu.current?.getBoundingClientRect() ?? null;
    void choose(id === "complete" ? onExportComplete : () => chooseExport(id));
  };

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
    <span
      ref={root}
      style={{ position: "relative", display: "inline-flex" }}
      // A press on the dimmed surround of the preview would drop the keyboard onto the page behind it.
      onMouseDown={(e) => {
        if (preview && (e.target as Element).classList.contains("modal-backdrop")) e.preventDefault();
      }}
    >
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
        <PdfPreviewWindow
          status={preview.status}
          bytes={preview.bytes}
          error={preview.error}
          message={previewMessage({ madeAtRevision: preview.made.revision, currentRevision: project.revision, last: preview.last })}
          typeface={preview.made.documentSettings?.font}
          printedNumber={printed}
          onBack={back}
          onSave={() => void savePdf()}
          onClose={closePreview}
          onOpenDocumentSetup={() => {
            closePreview();
            requestDocumentSetup();
          }}
        />
      )}
    </span>
  );
}
