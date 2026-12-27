import { useCallback, useEffect, useRef, type MutableRefObject } from "react";
import type { Project } from "../model";
import { storage } from "../storage";
import { setHeldPictures, setImageInserter, setImageSourceResolver } from "../editor/media";
import { collectAssetIds, createPendingAsset } from "../assets/assets";
import type { PendingAsset } from "../assets/types";
import { noteFrom } from "../research/pastedNotes";
import { working } from "./atWork";

// The open project's pictures: the resolver that turns an asset id into a blob address, its three
// caches (cleared and revoked whenever the open project changes), the insert-image path, and what a
// paste needs: how to store a file, and which pictures the project's store is known to hold.
// The shared resolver is set and cleared only here, per project: editor panes never touch it,
// so closing one pane cannot blank or kill the pictures another pane shows (CB-1).
export function useProjectAssets(
  current: MutableRefObject<Project | null>,
  project: Project | null,
  setError: (message: string) => void,
): {
  resolveAsset: (assetId: string) => Promise<string | null>;
  onInsertImage: (file: File) => Promise<{ assetId: string; alt: string; width: number; height: number } | null>;
} {
  const imageCache = useRef<Map<string, string>>(new Map());
  const createdBlobUrls = useRef<Set<string>>(new Set());
  const assetBytesCache = useRef<Map<string, PendingAsset>>(new Map());
  // By project, kept while the app runs: a picture cut out of the text is still in its store.
  const heldPictures = useRef<Map<string, Set<string>>>(new Map());

  const stageImage = useCallback(async (file: File, projectId: string) => {
    const pendingAsset = await working(async () => {
      const made = await createPendingAsset(new Uint8Array(await file.arrayBuffer()));
      await storage.stageAssets(projectId, [made]);
      return made;
    });
    assetBytesCache.current.set(pendingAsset.id, pendingAsset);
    heldPictures.current.get(projectId)?.add(pendingAsset.id);
    return {
      assetId: pendingAsset.id,
      alt: "",
      width: pendingAsset.meta.width,
      height: pendingAsset.meta.height,
    };
  }, []);

  useEffect(() => {
    if (!project?.id) {
      setImageSourceResolver(null);
      return;
    }

    const projectId = project.id;
    const resolver = async (assetId: string): Promise<string | null> => {
      const cached = imageCache.current.get(assetId);
      if (cached) return cached;
      try {
        const asset =
          assetBytesCache.current.get(assetId) ??
          (await storage.readAsset(projectId, assetId));
        assetBytesCache.current.set(assetId, asset);
        const url = URL.createObjectURL(
          new Blob([asset.bytes as unknown as BlobPart], { type: asset.meta.mime }),
        );
        createdBlobUrls.current.add(url);
        imageCache.current.set(assetId, url);
        return url;
      } catch {
        return null;
      }
    };

    setImageSourceResolver(resolver);

    // The store cannot be asked what it holds. What the project names is in it (a save that names a missing picture is
    // refused), so that is noted here, and again before a copy or a cut can take a name out of the text.
    const known = heldPictures.current.get(projectId) ?? new Set<string>();
    heldPictures.current.set(projectId, known);
    const note = (event?: Event) => {
      if (current.current?.id !== projectId) return known;
      for (const id of collectAssetIds(current.current)) known.add(id);
      // What is copied can also stand in an old version on show: no store lets go of a file that a version was saved with.
      const copied = event && getSelection();
      if (copied) {
        for (const picture of document.querySelectorAll<HTMLElement>("[data-asset-id]"))
          if (copied.containsNode(picture, true)) known.add(picture.dataset.assetId!);
        // Copied with the window round it (Select All outside the text) a mark is taken as it stands here, not as the editor writes it.
        for (const mark of document.querySelectorAll<HTMLElement>(".ProseMirror sup[data-footnote-id]"))
          if (copied.containsNode(mark, true)) mark.dataset.footnoteFrom = noteFrom(current.current, mark.dataset.footnoteId!);
      }
      return known;
    };
    note();
    setHeldPictures(note);
    setImageInserter((file) => stageImage(file, projectId));
    window.addEventListener("copy", note, true);
    window.addEventListener("cut", note, true);

    return () => {
      setImageSourceResolver(null);
      setHeldPictures(null);
      setImageInserter(null);
      window.removeEventListener("copy", note, true);
      window.removeEventListener("cut", note, true);
      for (const url of createdBlobUrls.current) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      }
      createdBlobUrls.current.clear();
      imageCache.current.clear();
      assetBytesCache.current.clear();
    };
  }, [project?.id]);

  const resolveAsset = useCallback(
    async (assetId: string): Promise<string | null> => {
      if (!current.current?.id) return null;
      const projectId = current.current.id;
      const cached = imageCache.current.get(assetId);
      if (cached) return cached;
      try {
        const asset =
          assetBytesCache.current.get(assetId) ??
          (await storage.readAsset(projectId, assetId));
        assetBytesCache.current.set(assetId, asset);
        const url = URL.createObjectURL(
          new Blob([asset.bytes as unknown as BlobPart], { type: asset.meta.mime }),
        );
        createdBlobUrls.current.add(url);
        imageCache.current.set(assetId, url);
        return url;
      } catch {
        return null;
      }
    },
    [],
  );

  const onInsertImage = useCallback(async (file: File) => {
    if (!current.current?.id) return null;
    try {
      return await stageImage(file, current.current.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      throw err;
    }
  }, []);

  return { resolveAsset, onInsertImage };
}
