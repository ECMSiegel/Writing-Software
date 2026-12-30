import { useLayoutEffect, useRef, useState } from "react";
import { AlertCircle, Check, History, PanelLeftClose, PanelRight, Trash2 } from "lucide-react";
import { listTitle } from "../research/citationStyle";
import { focusByKey } from "../components/focusByKey";
import type { Transaction } from "@tiptap/pm/state";
import type { Entry, Project } from "../model";
import type { SaveStatus } from "../save-queue";
import { ExportMenu } from "../export/ExportMenu";
import type { ExportProject } from "../export/document";
import { getAction, hintFor, runAction } from "../actions/registry";
import { useAppContext } from "../actions/context";
import { HealthPopover } from "./HealthPopover";
import { onSaveStatus, saveStatusNow } from "./saveStatus";
import { isDocumentSetupOpen } from "./useDocumentSetup";
import { OverflowTip } from "../components/OverflowTip";

/** The Saved mark's word: its name for a screen reader, and its tip. */
const SAVE_WORDS: Record<SaveStatus["state"], string> = {
  saved: "Saved",
  pending: "Unsaved edits",
  saving: "Saving…",
  error: "Save failed",
};

/** An icon button's tip: the action's own label and, when it has a key, the key. */
const tipFor = (id: string) => {
  const hint = hintFor(id);
  return (getAction(id)?.label ?? "") + (hint ? ` (${hint})` : "");
};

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
  goToFootnote: (footnoteId: string, entryId?: string) => void;
  snapshot: () => void;
}) {
  const [status, setStatus] = useState(saveStatusNow);
  useLayoutEffect(() => onSaveStatus(setStatus), []);
  const savedRef = useRef<HTMLButtonElement>(null);
  // WS-15: the sidebar button runs Toggle sidebar, as the key does (pin and unpin; a tucked sidebar comes back).
  const actionCtx = useAppContext();
  return (
      <header className="topbar bar bar-main work-column">
        <div className="cluster gap-2">
          <OverflowTip label={tipFor("toggleSidebar")} always>
            <button
              className="icon-button slot icon-grow"
              aria-label="Toggle sidebar"
              onClick={() => runAction("toggleSidebar", actionCtx)}
            >
              <PanelLeftClose size={16} />
            </button>
          </OverflowTip>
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
                    <OverflowTip label={"Delete " + item.kind} always>
                      <button
                        className="delete-entry icon-button slot icon-grow"
                        aria-label={"Delete " + item.kind}
                        onClick={() => remove(item)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </OverflowTip>
                  </>
                ) : destination === "bibliography" ? (
                  listTitle(project?.research)
                ) : destination === "contents" ? (
                  "Contents"
                ) : (
                  "Manuscript"
                )}
              </li>
            </ol>
          </nav>
        </div>
        <div className="cluster gap-2 flush-end">
          <OverflowTip label={SAVE_WORDS[status.state]} always closed={!!healthAt} drawn>
            <button
              tabIndex={0}
              ref={savedRef}
              type="button"
              className={"save-status icon-button slot icon-grow " + status.state}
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
              <span className="visually-hidden">{SAVE_WORDS[status.state]}</span>
            </button>
          </OverflowTip>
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
          <OverflowTip label={tipFor("snapshot")} always>
            <button tabIndex={0} className="snapshot-button icon-button slot icon-grow" aria-label="Snapshot" onClick={snapshot}>
              <History size={16} />
            </button>
          </OverflowTip>
          <OverflowTip label={tipFor("documentSetup")} always>
            <button
              tabIndex={0}
              className="document-setup-button icon-button slot icon-grow"
              aria-label="Document setup"
              aria-pressed={isDocumentSetupOpen()}
              onClick={() => runAction("documentSetup", actionCtx)}
            >
              <PanelRight size={16} />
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
                label: "toc" in patch ? "Table of contents" : "Bibliography in exports",
                undo: true,
              })
            }
            onExportComplete={exportCompleteProject}
            onGoToCitation={(i) => { if (i.footnoteId) goToFootnote(i.footnoteId, i.entryId); }}
          />
        </div>
      </header>
  );
}
