import type { PendingAsset } from "./types";

/** Picture files kept for a quick return, in bytes: about sixteen large photographs. What is on the page is kept beyond it. */
export const PICTURE_ROOM = 64 * 1024 * 1024;
/** How long an address may take from being handed out to standing on the page. */
const DRAWING_MS = 1000;

/** The pixel size of each picture drawn so far, by asset id: one that has to be read again keeps its box while it is on its way. */
export const drawnSizes = new Map<string, { width: number; height: number }>();

type Picture = { url: string; size: number; inHand: number };

/**
 * The blob addresses of the open project's pictures. A picture is read once however often it is asked for while the
 * read is on its way, and its bytes go once its address exists. Beyond PICTURE_ROOM the pictures longest out of sight
 * are let go and read again when they are next shown.
 */
export function pictureAddresses(read: (projectId: string, assetId: string) => Promise<PendingAsset>) {
  /** Longest out of sight first. */
  const held = new Map<string, Picture>();
  const reading = new Map<string, Promise<string | null>>();
  /** Stored a moment ago and not drawn yet. */
  const pasted = new Map<string, PendingAsset>();
  let size = 0;
  /** Counts the projects left, so a read that ends after its project was left makes no address. */
  let visit = 0;

  const letGo = () => {
    if (size <= PICTURE_ROOM) return;
    const onPage = new Set(Array.from(document.images, (img) => img.src));
    for (const [id, picture] of [...held]) {
      if (onPage.has(picture.url)) {
        held.delete(id);
        held.set(id, picture);
      } else if (!picture.inHand && size > PICTURE_ROOM) {
        URL.revokeObjectURL(picture.url);
        held.delete(id);
        size -= picture.size;
      }
    }
  };

  const handOut = (id: string, picture: Picture) => {
    held.delete(id);
    held.set(id, picture);
    picture.inHand += 1;
    setTimeout(() => {
      picture.inHand -= 1;
      letGo();
    }, DRAWING_MS);
    return picture.url;
  };

  return {
    async address(projectId: string, assetId: string): Promise<string | null> {
      const picture = held.get(assetId);
      if (picture) return handOut(assetId, picture);
      const onItsWay = reading.get(assetId);
      if (onItsWay) return onItsWay;
      const mine = visit;
      const job = (async () => {
        try {
          const asset = await (pasted.get(assetId) ?? read(projectId, assetId));
          if (mine !== visit) return null;
          const url = URL.createObjectURL(new Blob([asset.bytes as unknown as BlobPart], { type: asset.meta.mime }));
          pasted.delete(assetId);
          size += asset.bytes.length;
          return handOut(assetId, { url, size: asset.bytes.length, inHand: 0 });
        } catch {
          return null;
        } finally {
          if (mine === visit) reading.delete(assetId);
        }
      })();
      reading.set(assetId, job);
      return job;
    },
    pasted(asset: PendingAsset) {
      if (!held.has(asset.id)) pasted.set(asset.id, asset);
    },
    /** The project is left: every address goes. */
    clear() {
      for (const { url } of held.values()) URL.revokeObjectURL(url);
      held.clear();
      reading.clear();
      pasted.clear();
      size = 0;
      visit += 1;
    },
  };
}
