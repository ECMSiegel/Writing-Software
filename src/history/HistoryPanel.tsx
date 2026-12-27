import { History, Plus, X } from "lucide-react";
import type { Project, Version } from "../model";
import { TimeSlider } from "./TimeSlider";
import { formatDate } from "../dates";

type Props = {
  versions: Version[] | null;
  history: boolean;
  onShow: (automatic: boolean, keepPreview?: boolean) => void;
  onClose: () => void;
  onSnapshot: () => void;
  onOpenVersion: (v: Version) => void;
  loadVersion: (v: Version) => Promise<Project>;
  resolveAsset: (id: string) => Promise<string | null>;
  onRestoreLoaded: (state: Project, name: string) => void;
  onCompareLoaded: (state: Project, name: string, createdAt: string) => void;
};

/** The Versions side panel (snapshots and recovery history). */
export function HistoryAside({ versions, history, onShow, onClose, onSnapshot, onOpenVersion, loadVersion, resolveAsset, onRestoreLoaded, onCompareLoaded }: Props) {
  if (!versions) return null;
  return (
    <aside className="versions stack gap-4">
      <div className="versions-top stack gap-4">
        <div className="panel-heading bar">
          <h2 className="panel-title">Snapshots &amp; history</h2>
          <button aria-label="Close snapshots & history" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="version-tabs cluster gap-4">
          <button className={!history ? "selected" : ""} onClick={() => onShow(false, true)}>
            Snapshots
          </button>
          <button className={history ? "selected" : ""} onClick={() => onShow(true, true)}>
            Recovery history
          </button>
        </div>
        <p className="panel-help">
          {history ? "Previous saved states, kept automatically." : "Milestones you chose to keep."}
        </p>
      </div>
      {!history && (
        <div className="cluster">
          {/* .row with the panel's zero edge: its plus stands under the title, like the rows below. */}
          <button className="row" onClick={onSnapshot}>
            <Plus size={16} /> Take snapshot
          </button>
        </div>
      )}
      {history && versions.length > 0 && (
        <TimeSlider versions={versions} load={loadVersion} resolveAsset={resolveAsset} onRestore={onRestoreLoaded} onCompare={onCompareLoaded} />
      )}
      {versions.length === 0 && (
        <p className="panel-help">
          {history ? "History appears after your next save." : "Take a snapshot before taking a new direction."}
        </p>
      )}
      <div className="stack gap-0">
        {versions.map((v) => (
          <button className="version-item row" key={v.id} onClick={() => onOpenVersion(v)}>
            <History size={16} />
            <span className="stack gap-1">
              <strong>{v.name}</strong>
              <small>{formatDate(new Date(v.createdAt), true)}</small>
            </span>
          </button>
        ))}
      </div>
    </aside>
  );
}
