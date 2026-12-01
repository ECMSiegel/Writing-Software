import { ImageRun } from "docx";
import type { Block } from "../document";

export const imageRun = (b: Block) => {
  const img = b.image!;
  return new ImageRun({
    type: img.mime === "image/png" ? "png" : "jpg",
    data: img.bytes,
    // docx sizes images in pixels (96 per inch); blocks are in points.
    transformation: {
      width: Math.max(1, Math.round(img.width / 0.75)),
      height: Math.max(1, Math.round(img.height / 0.75)),
    },
    altText: {
      name: img.assetId.slice(0, 12),
      description: img.alt,
      title: img.alt,
    },
  });
};
