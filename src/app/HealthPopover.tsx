import { useEffect, useLayoutEffect, useRef, useState } from "react";
import "../components/popover.css";
import { describeLastCopy } from "../carry/lastCopy";
import { keepKeyFromText } from "../components/keepKeyFromText";
import { onPressOutside } from "../components/pressOutside";
import { formatDate } from "../dates";
import { backupFolder } from "../settings/defs/backup";
import { DriveHealth } from "./DriveHealth";
import { readSetting } from "../settings/store";
import { listBackups, newestBackup } from "../native/backup";
import { projectHealth, type Health } from "../native/health";
import { revealPath } from "../native/shell";
import { storage } from "../storage";
import { home } from "../storeHomes/home";
import { capabilities } from "../web/capabilities";
import type { SaveStatus } from "../save-queue";

export type HealthRow = { label: string; value: string };
export type BackupState = { state: "off" } | { state: "none" } | { state: "unread" } | { state: "at"; madeAt: string };

const when = (iso: string) => formatDate(new Date(iso), true);

const COULD_NOT_READ = "Could not be read";

/** The five facts a person sees in the health popover, in order. `failed` means the health read itself errored. */
export function healthRows(
  health: Health | null,
  status: SaveStatus,
  backup: BackupState,
  failed = false,
): HealthRow[] {
  const waiting = failed ? COULD_NOT_READ : "Checking";
  const lastSaved =
    status.state === "pending"
      ? "Waiting to save"
      : status.state === "saving"
        ? "Saving now"
        : status.state === "error"
          ? `Not saved: ${status.message ?? "unknown error"}`
          : !health
            ? waiting
            : health.savedAt
              ? when(health.savedAt)
              : "Unknown";
  const check = !health ? waiting : health.check === "ok" ? "Passed" : `Problem: ${health.check}`;
  const safety = !health ? waiting : health.safetyCopyAt ? when(health.safetyCopyAt) : "None yet";
  const readable = !health ? waiting : health.readableCopyCurrent ? "Up to date" : "Out of date";
  const lastBackup =
    backup.state === "at" ? when(backup.madeAt) : { off: "Off", none: "None yet", unread: COULD_NOT_READ }[backup.state];
  const rows = [
    { label: "Last saved", value: lastSaved },
    { label: "Storage check", value: check },
    { label: "Safety copy from the last session", value: safety },
    { label: "Readable copy", value: readable },
    { label: "Last backup", value: lastBackup },
  ];
  // A browser keeps no safety copy, readable copy or backup folder: it has the last copy the
  // writer saved, which may only have been handed over.
  if (home().kind === "web") {
    const changed = !!health?.changedSinceCopy || status.state !== "saved";
    const copy = health?.safetyCopyAt && health.copyOutcome
      ? { at: health.safetyCopyAt, outcome: health.copyOutcome, revision: changed ? 1 : 0 }
      : null;
    rows.splice(2, 3, { label: "Last copy", value: health ? describeLastCopy(copy, 0) : safety });
  }
  return rows;
}

/** The backup folder setting ("backup.folder"; empty or missing means off). A folder that cannot be
 *  looked into (a drive unplugged, a folder renamed) is "unread": it may well hold copies. */
export async function readBackup(projectId: string): Promise<BackupState> {
  const folder = readSetting(backupFolder);
  if (!folder) return { state: "off" };
  const items = await listBackups(projectId, folder).catch(() => null);
  if (!items) return { state: "unread" };
  const latest = newestBackup(items);
  return latest ? { state: "at", madeAt: latest.item.madeAt } : { state: "none" };
}

export function HealthPopover({
  projectId,
  status,
  anchor,
  onClose,
}: {
  projectId: string;
  status: SaveStatus;
  anchor: DOMRect;
  /** `restore` is true when Escape closed it (focus goes back to the Saved mark), false for a press outside. */
  onClose: (restore: boolean) => void;
}) {
  const [health, setHealth] = useState<Health | null>(null);
  const [backup, setBackup] = useState<BackupState>({ state: "off" });
  const [root, setRoot] = useState("");
  const [failed, setFailed] = useState<string | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(anchor.left);

  useEffect(() => {
    let live = true;
    projectHealth(projectId)
      .then((h) => live && setHealth(h))
      .catch((e) => live && setFailed(String(e)));
    void readBackup(projectId).then((b) => live && setBackup(b));
    storage.path().then((p) => live && setRoot(p)).catch(() => {});
    return () => {
      live = false;
    };
    // In a browser, read again when a save finishes: "changed since" speaks of what is stored now.
  }, [projectId, home().kind === "web" && status.state]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose(true);
    };
    document.addEventListener("keydown", onKey);
    // A press and not a `mousedown`: an iPad sends none for a tap on what is not a control.
    const unpress = onPressOutside((target) => !target.closest(".health-popover"), () => onClose(false));
    return () => {
      document.removeEventListener("keydown", onKey);
      unpress();
    };
  }, [onClose]);

  useLayoutEffect(() => {
    const element = popoverRef.current;
    if (!element) return;

    const place = () => {
      const width = element.getBoundingClientRect().width;
      setLeft(Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8)));
    };

    place();
    const observer = new ResizeObserver(place);
    observer.observe(element);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [anchor.left]);

  return (
    <div
      ref={popoverRef}
      className="popover panel health-popover"
      role="dialog"
      aria-label="Storage health"
      // A click on a row leaves the focus here, and its keys stop here: none replaces the words selected behind.
      tabIndex={-1}
      onKeyDown={keepKeyFromText}
      style={{
        position: "fixed",
        left,
        // Always opens just below the Saved mark; in a short window it scrolls rather than moving up over the mark.
        top: anchor.bottom + 4,
        maxHeight: Math.max(120, window.innerHeight - anchor.bottom - 8),
        // Its own content width, never the room left of the window's edge (that squeezed the rows); clamped above.
        width: "max-content",
        // A value too long for the window wraps inside it; the labels keep their width.
        maxWidth: "calc(100vw - 16px)",
        overflowY: "auto",
      }}
    >
      {healthRows(health, status, backup, failed !== null).map((row) => (
        <div className="row" key={row.label} style={{ flexShrink: 0 }}>
          <span className="row-label" style={{ flexShrink: 0 }}>{row.label}</span>
          <span className="row-value" style={{ minWidth: 0, overflowWrap: "anywhere" }}>{row.value}</span>
        </div>
      ))}
      {import.meta.env.VITE_FOLIO_HOME === "web" && (
        <DriveHealth projectId={projectId} onDone={() => popoverRef.current?.focus()} onClose={() => onClose(true)} />
      )}
      {capabilities.revealInFinder() && (
        <button
          type="button"
          tabIndex={0}
          className="row"
          style={{ flexShrink: 0 }}
          disabled={!root}
          onClick={() => void revealPath(`${root}/${projectId}`)}
        >
          Show in Finder
        </button>
      )}
    </div>
  );
}
