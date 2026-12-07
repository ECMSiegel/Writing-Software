import { History, Plus, X } from "lucide-react";
import type { Entry, Project, Version } from "../model";
import type { RestorePatch } from "../organization/revisionDiff";
import { TimeSlider } from "./TimeSlider";

type Props = {
  project: Project | null;
  versions: Version[] | null;
  history: boolean;
  preview: Project | null;
  previewName: string;
  onShow: (automatic: boolean) => void;
  onClose: () => void;
  onSnapshot: () => void;
  onOpenVersion: (v: Version) => void;
  onClosePreview: () => void;
  onRestoreEntry: (entry: Entry, patch?: RestorePatch) => void;
  onRestoreVersion: () => void;
  loadVersion: (v: Version) => Promise<Project>;
  onRestoreLoaded: (state: Project, name: string) => void;
  onCompareLoaded: (state: Project, name: string, createdAt: string) => void;
};

/** The Versions side panel (snapshots and recovery history). */
export function HistoryAside({ versions, history, onShow, onClose, onSnapshot, onOpenVersion, loadVersion, onRestoreLoaded, onCompareLoaded }: Props) {
  if (!versions) return null;
  return (
    <aside className="versions stack gap-4">
      <div className="panel-heading bar">
        <h2 className="panel-title">Versions</h2>
        <button aria-label="Close versions" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <div className="version-tabs">
        <button className={!history ? "selected" : ""} onClick={() => onShow(false)}>
          Snapshots
        </button>
        <button className={history ? "selected" : ""} onClick={() => onShow(true)}>
          Recovery history
        </button>
      </div>
      <p className="panel-help">
        {history ? "Previous saved states, kept automatically." : "Milestones you chose to keep."}
      </p>
      {!history && (
        <button className="primary" onClick={onSnapshot}>
          <Plus size={16} /> Create snapshot
        </button>
      )}
      {history && versions.length > 0 && (
        <TimeSlider versions={versions} load={loadVersion} onRestore={onRestoreLoaded} onCompare={onCompareLoaded} />
      )}
      {versions.length === 0 && (
        <p className="empty-hint">
          {history ? "History appears after your next save." : "Keep a version before taking a new direction."}
        </p>
      )}
      <div className="stack gap-0">
        {versions.map((v) => (
          <button className="version-item row" key={v.id} onClick={() => onOpenVersion(v)}>
            <History size={16} />
            <span className="stack gap-1">
              <strong>{v.name}</strong>
              <small>{new Date(v.createdAt).toLocaleString()}</small>
            </span>
          </button>
        ))}
      </div>
    </aside>
  );
}
