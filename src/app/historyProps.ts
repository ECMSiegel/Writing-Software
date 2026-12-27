import type { ComponentProps, Dispatch, MutableRefObject, SetStateAction } from "react";
import type { Project, Version } from "../model";
import { commentsForDisplay } from "../organization/healComments";
import { storage } from "../storage";
import type { HistoryAside } from "../history/HistoryPanel";

export type HistoryPropsInput = {
  versions: Version[] | null;
  history: boolean;
  showVersions: (automatic?: boolean, keepPreview?: boolean) => void;
  setVersions: Dispatch<SetStateAction<Version[] | null>>;
  snapshot: () => void;
  run: (action: () => Promise<void>) => Promise<void>;
  project: Project | null;
  current: MutableRefObject<Project | null>;
  setPreview: Dispatch<SetStateAction<Project | null>>;
  setPreviewName: Dispatch<SetStateAction<string>>;
  setPreviewAt: Dispatch<SetStateAction<string | undefined>>;
  restoreVersion: (target?: Project | null, targetName?: string) => void;
  resolveAsset: (assetId: string) => Promise<string | null>;
};

export function makeHistoryProps({
  versions,
  history,
  showVersions,
  setVersions,
  snapshot,
  run,
  project,
  current,
  setPreview,
  setPreviewName,
  setPreviewAt,
  restoreVersion,
  resolveAsset,
}: HistoryPropsInput): ComponentProps<typeof HistoryAside> {
  return {
    versions, history,
    onShow: showVersions,
    // Closing the panel keeps a version's pages: where the panel lies over them (narrow windows)
    // this is how Back and Restore come into reach.
    onClose: () => setVersions(null),
    onSnapshot: snapshot,
    onOpenVersion: (v: Version) =>
      void run(async () => {
        const startedIn = project!.id;
        const loaded = await storage.version(startedIn, v.id, history);
        if (current.current?.id !== startedIn) return; // another project opened during the read
        setPreview(commentsForDisplay(loaded)); // a version is converted where it is shown
        setPreviewName(v.name);
        setPreviewAt(v.createdAt);
      }),
    onRestoreLoaded: (p: Project, name: string) => restoreVersion(p, name),
    onCompareLoaded: (state: Project, name: string, createdAt: string) => { setPreview(commentsForDisplay(state)); setPreviewName(name); setPreviewAt(createdAt); },
    loadVersion: (v: Version) => storage.version(project!.id, v.id, true),
    resolveAsset,
  };
}
