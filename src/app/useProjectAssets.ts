import { useCallback, useEffect, useRef, type MutableRefObject } from "react";
import type { Project } from "../model";
import { storage } from "../storage";
import { setImageSourceResolver } from "../editor/media";
import { createPendingAsset } from "../assets/assets";
import type { PendingAsset } from "../assets/types";

// The open project's pictures: the resolver that turns an asset id into a blob address, its three
// caches (cleared and revoked whenever the open project changes), and the insert-image path.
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

    return () => {
      setImageSourceResolver(null);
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
    const projectId = current.current.id;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pendingAsset = await createPendingAsset(bytes);
      await storage.stageAssets(projectId, [pendingAsset]);
      assetBytesCache.current.set(pendingAsset.id, pendingAsset);
      return {
        assetId: pendingAsset.id,
        alt: "",
        width: pendingAsset.meta.width,
        height: pendingAsset.meta.height,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      throw err;
    }
  }, []);

  return { resolveAsset, onInsertImage };
}
