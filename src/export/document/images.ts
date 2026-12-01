import type { JSONContent } from "@tiptap/react";
import type { AssetId, PendingAsset } from "../../assets/types";
import type { Block } from "./index";

// An image block, shrunk (never enlarged) to fit the text width and page height.
export function createImageBlock(
  assets: Map<AssetId, PendingAsset>,
  textHeight: number,
) {
  const imageBlock = (node: JSONContent, maxWidth: number): Block => {
    const assetId = String(node.attrs?.assetId ?? "");
    const asset = assets.get(assetId);
    if (!asset)
      throw new Error(
        `An image is missing from this export (asset ${assetId.slice(0, 12) || "unknown"}). Restore the image or remove it from the document before exporting.`,
      );
    const positive = (v: unknown) =>
      typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined;
    const ratio = asset.meta.height / asset.meta.width;
    let w = positive(node.attrs?.width);
    let h = positive(node.attrs?.height);
    if (w && !h) h = w * ratio;
    else if (!w && h) w = h / ratio;
    else if (!w || !h) {
      w = asset.meta.width;
      h = asset.meta.height;
    }
    // Display pixels to points, then shrink (never enlarge) to fit.
    w *= 0.75;
    h *= 0.75;
    const scale = Math.min(1, maxWidth / w, textHeight / h);
    return {
      kind: "image",
      runs: [],
      image: {
        assetId,
        bytes: asset.bytes,
        mime: asset.meta.mime,
        width: w * scale,
        height: h * scale,
        alt: String(node.attrs?.alt ?? ""),
      },
    };
  };
  return imageBlock;
}
