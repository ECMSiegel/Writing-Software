import { useLayoutEffect, useRef, useState } from "react";
import { AlertCircle, Check, History, PanelLeftClose, Trash2 } from "lucide-react";
import { listTitle } from "../research/citationStyle";
import { focusByKey } from "../components/focusByKey";
import type { Transaction } from "@tiptap/pm/state";
import type { Entry, Project } from "../model";
import type { SaveStatus } from "../save-queue";
import { ExportMenu } from "../export/ExportMenu";
import type { ExportProject } from "../export/document";
import { hintFor, runAction } from "../actions/registry";
import { useAppContext } from "../actions/context";
import { HealthPopover } from "./HealthPopover";
import { OverflowTip } from "../components/OverflowTip";

/** WS-7 (W11): under this top bar width Snapshot and Export show their icons only. */
const COMPACT_BELOW = 520;

type Mutate = (
  change: (p: Project) => Project,
  edit?: { entryId: string; transaction: Transaction },
  undo?: { label?: string; undo?: boolean; restore?: boolean },
) => void;

/** The bar above the page: sidebar toggle, breadcrumb (with rename and delete for a section), save status, Snapshot and Export. */
export function Topbar({
  writing,
  item,
  rename,
  remove,
  destination,
  status,
  healthAt,
  setHealthAt,
  project,
  exportProject,
  exportMenuOpen,
  setExportMenuOpen,
  setNotice,
  setError,
  mutate,
  exportCompleteProject,
  goToFootnote,
  snapshot,
}: {
  writing: boolean;
  item: Entry | undefined;
  rename: (e: Entry) => void;
  remove: (e: Entry) => void;
  destination: string;
  status: SaveStatus;
  healthAt: DOMRect | null;
  setHealthAt: (at: DOMRect | null) => void;
  project: Project | null;
  exportProject: ExportProject;
  exportMenuOpen: boolean;
  setExportMenuOpen: (open: boolean) => void;
  setNotice: (text: string) => void;
  setError: (text: string) => void;
  mutate: Mutate;
  exportCompleteProject: () => Promise<void>;
  goToFootnote: (footnoteId: string) => void;
  snapshot: () => void;
}) {
  const savedRef = useRef<HTMLButtonElement>(null);
  // WS-15: the sidebar button runs Toggle sidebar, as the key does (pin and unpin; a tucked sidebar comes back).
  const actionCtx = useAppContext();
  // The bar's own width (not saved): a narrow bar gives the section name the room of Snapshot's and Export's words.
  const header = useRef<HTMLElement>(null);
  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => {
    const el = header.current;
    if (!el) return;
    const measure = () => setCompact(el.getBoundingClientRect().width < COMPACT_BELOW);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
      <header ref={header} className="topbar bar bar-main work-column">
        <div className="cluster gap-2">
          <button
            className="slot"
            aria-label="Toggle sidebar"
            title={`Toggle sidebar (${hintFor("toggleSidebar")})`}
            onClick={() => runAction("toggleSidebar", actionCtx)}
          >
            <PanelLeftClose size={16} />
          </button>
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <ol>
              <li aria-current="page">
                {writing && item ? (
                  <>
                    <OverflowTip label={item.title}>
                      <button
                        className="breadcrumb-title"
                        aria-label={"Rename " + item.kind}
                        onClick={() => rename(item)}
                      >
                        {item.title}
                      </button>
                    </OverflowTip>
                    <button
                      className="delete-entry"
                      title={"Delete " + item.kind}
                      aria-label={"Delete " + item.kind}
                      onClick={() => remove(item)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </>
                ) : destination === "bibliography" ? (
                  listTitle(project?.research)
                ) : destination === "comments" ? (
                  "Comments"
                ) : (
                  "Manuscript"
                )}
              </li>
            </ol>
          </nav>
        </div>
        <div className="cluster gap-4">
          <button
            tabIndex={0}
            ref={savedRef}
            type="button"
            className={"save-status " + status.state}
            aria-haspopup="dialog"
            onClick={(e) => setHealthAt(e.currentTarget.getBoundingClientRect())}
          >
            {status.state === "saved" ? (
              <Check size={16} />
            ) : status.state === "error" ? (
              <AlertCircle size={16} />
            ) : (
              <span className="save-dot" />
            )}
            {status.state === "saved"
              ? "Saved"
              : status.state === "pending"
                ? "Unsaved edits"
                : status.state === "saving"
                  ? "Saving…"
                  : "Save failed"}
          </button>
          {healthAt && project && (
            <HealthPopover
              projectId={project.id}
              status={status}
              anchor={healthAt}
              onClose={(restore) => {
                setHealthAt(null);
                if (restore) focusByKey(savedRef.current);
              }}
            />
          )}
          <OverflowTip label="Snapshot" always={compact}>
            <button tabIndex={0} className="snapshot-button" aria-label="Snapshot" onClick={snapshot}>
              <History size={16} /> {compact ? <span className="visually-hidden">Snapshot</span> : "Snapshot"}
            </button>
          </OverflowTip>
          <ExportMenu
            project={exportProject}
            open={exportMenuOpen}
            onOpenChange={setExportMenuOpen}
            onNotice={setNotice}
            onError={setError}
            onSettingsChange={(patch) =>
              mutate((p) => ({ ...p, documentSettings: { ...p.documentSettings, ...patch } }), undefined, {
                label: `Export setting: ${Object.keys(patch).join(", ")}`,
                undo: true,
              })
            }
            onExportComplete={exportCompleteProject}
            onGoToCitation={(i) => { if (i.footnoteId) goToFootnote(i.footnoteId); }}
            compact={compact}
          />
        </div>
      </header>
  );
}
