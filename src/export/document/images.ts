import type { JSONContent } from "@tiptap/react";
import type { AssetId, PendingAsset } from "../../assets/types";
import type { Block } from "./index";

export const missingImage = (id: string) =>
  new Error(
    `An image is missing from this export (asset ${id.slice(0, 12) || "unknown"}). Restore the image or remove it from the document before exporting.`,
  );

// An image block, shrunk (never enlarged) to fit the text width and page height.
// A caption comes out as a second, centred paragraph one point smaller than the body text.
export function createImageBlock(
  assets: Map<AssetId, PendingAsset>,
  textHeight: number,
  bodySize = 12,
  lineSpacing = 1,
) {
  // A captioned image leaves room for its caption (two lines and the 12 pt padding) so the pair fits one page.
  const captionRoom = 12 + bodySize * lineSpacing * 2 + 1;
  const imageBlock = (node: JSONContent, maxWidth: number): Block[] => {
    const assetId = String(node.attrs?.assetId ?? "");
    const asset = assets.get(assetId);
    if (!asset) throw missingImage(assetId);
    if (asset.meta.mime !== "image/png" && asset.meta.mime !== "image/jpeg")
      throw new Error("A saved source page cannot be exported as an image.");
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
    const caption = node.attrs?.caption;
    const hasCaption = typeof caption === "string" && caption.trim() !== "";
    const scale = Math.min(1, maxWidth / w, (hasCaption ? Math.max(1, textHeight - captionRoom) : textHeight) / h);
    const href = node.attrs?.href;
    const image: Block = {
      kind: "image",
      runs: [],
      ...(hasCaption ? { keepNext: true } : {}),
      image: {
        assetId,
        bytes: asset.bytes,
        mime: asset.meta.mime,
        width: w * scale,
        height: h * scale,
        alt: String(node.attrs?.alt ?? ""),
        ...(typeof href === "string" && /^(https?|mailto):/i.test(href) ? { href } : {}),
      },
    };
    return hasCaption
      ? [
          image,
          { kind: "paragraph", style: "caption", align: "center", firstLineIndent: 0, runs: [{ text: caption, fontSize: bodySize - 1 }] },
        ]
      : [image];
  };
  return imageBlock;
}
