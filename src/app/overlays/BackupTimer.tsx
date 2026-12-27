import { useEffect, useRef } from "react";
import type { AppContext } from "../../actions/context";
import { backupError, backupNow, dailyBackupDue, listBackups, movedAway } from "../../native/backup";
import { backupFolder, backupKeep } from "../../settings/defs/backup";
import { useSetting } from "../../settings/store";
import { takeSetAside } from "../setAside";
import { capabilities } from "../../web/capabilities";
import { defineOverlay } from "../overlays";

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
// A tab close is seen by the tab observer and by the project-id cleanup; one backup is enough.
const CLOSE_WINDOW = 5000;

export class BackupFailureBackoff {
  private readonly failedAt = new Map<string, number>();

  // One project's failure must not stop backups of other projects in the same folder.
  private key(folder: string, id: string) {
    return `${folder}\n${id}`;
  }

  shouldSkip(folder: string, id: string, now = Date.now()): boolean {
    const key = this.key(folder, id);
    const failed = this.failedAt.get(key);
    if (failed === undefined) return false;
    if (now - failed >= DAY) {
      this.failedAt.delete(key);
      return false;
    }
    return true;
  }

  recordFailure(folder: string, id: string, now = Date.now()): boolean {
    if (this.shouldSkip(folder, id, now)) return false;
    this.failedAt.set(this.key(folder, id), now);
    return true;
  }

  clear(folder?: string, id?: string) {
    if (folder === undefined || id === undefined) this.failedAt.clear();
    else this.failedAt.delete(this.key(folder, id));
  }
}

type Config = { project: NonNullable<AppContext["project"]>; folder: string; keep: number };

function BackupTimer({ ctx }: { ctx: AppContext }) {
  const [folder] = useSetting(backupFolder);
  const [keep] = useSetting(backupKeep);
  const project = ctx.project;
  const configs = useRef(new Map<string, Config>());
  const failures = useRef(new BackupFailureBackoff());
  const notify = useRef(ctx.notify);
  const currentId = useRef(project?.id);
  const effectLive = useRef(false);
  const close = useRef<(id: string) => void>(() => {});
  const closedAt = useRef(new Map<string, number>());
  currentId.current = project?.id;
  notify.current = ctx.notify;

  for (const [id, config] of configs.current) configs.current.set(id, { ...config, folder, keep });
  const recentlyClosed = (id: string) => Date.now() - (closedAt.current.get(id) ?? -Infinity) < CLOSE_WINDOW;
  if (project && !recentlyClosed(project.id)) configs.current.set(project.id, { project, folder, keep });

  close.current = (id) => {
    if (recentlyClosed(id)) return;
    closedAt.current.set(id, Date.now());
    // Moved to the Trash: its folder is gone, so a backup would only fail and replace the Undo notice.
    if (takeSetAside(id)) {
      configs.current.delete(id);
      return;
    }
    const config = configs.current.get(id);
    configs.current.delete(id);
    if (!config?.folder || failures.current.shouldSkip(config.folder, config.project.id)) return;
    void backupNow(config.project.id, config.folder, config.keep, config.project.title)
      .then(() => {
        failures.current.clear(config.folder, config.project.id);
        window.dispatchEvent(new Event("personal-word:backup-made"));
      })
      .catch((error) => {
        if (movedAway(error)) return;
        if (failures.current.recordFailure(config.folder, config.project.id)) {
          notify.current(`Automatic backup of ${config.project.title} could not be made: ${backupError(error)}`);
        }
      });
  };

  useEffect(() => {
    if (!folder) return;
    const closedTabs = () => {
      for (const id of configs.current.keys()) {
        if (!document.querySelector(`[data-tab-id="${CSS.escape(id)}"]`)) close.current(id);
      }
    };
    const observer = new MutationObserver((records) => {
      const changedTabs = records.some((record) =>
        record.target instanceof Element && !!record.target.closest(".project-tabs") ||
        [...record.addedNodes, ...record.removedNodes].some((node) =>
          node instanceof Element && (node.matches(".project-tabs") || !!node.querySelector(".project-tabs")),
        ),
      );
      if (changedTabs) closedTabs();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      window.setTimeout(closedTabs, 0);
    };
  }, [folder]);

  useEffect(() => {
    const id = project?.id;
    if (!id) return;
    // Opened again (Undo of a Trash): a mark no close took must not skip its next ordinary close.
    takeSetAside(id);
    closedAt.current.delete(id);
    effectLive.current = true;
    return () => {
      effectLive.current = false;
      window.setTimeout(() => {
        // StrictMode replays effects on mount. It is not a project close if the same id
        // is still mounted when this deferred check runs.
        if (effectLive.current && currentId.current === id) return;
        if (document.querySelector(`[data-tab-id="${CSS.escape(id)}"]`)) return;
        close.current(id);
      }, 0);
    };
  }, [project?.id]);

  useEffect(() => {
    failures.current.clear();
  }, [folder]);

  useEffect(() => {
    if (configs.current.size === 0 || !folder) return;
    let live = true;
    let checking = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        for (const [id, config] of configs.current) {
          if (!live || !document.querySelector(`[data-tab-id="${CSS.escape(id)}"]`) || !config.folder || failures.current.shouldSkip(config.folder, id)) continue;
          try {
            const backups = await listBackups(id, config.folder);
            if (!live) return;
            if (dailyBackupDue(config.project, backups, Date.now())) {
              await backupNow(id, config.folder, config.keep, config.project.title);
              failures.current.clear(config.folder, id);
              window.dispatchEvent(new Event("personal-word:backup-made"));
            }
          } catch (error) {
            if (movedAway(error)) continue;
            if (failures.current.recordFailure(config.folder, id) && live) {
              notify.current(`Automatic backup of ${config.project.title} could not be made: ${backupError(error)}`);
            }
          }
        }
      } finally {
        checking = false;
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), HOUR);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [project?.id, folder, keep]);

  return null;
}

defineOverlay({ id: "backupTimer", render: (ctx) => (capabilities.backupToFolder() ? <BackupTimer ctx={ctx} /> : null) });
