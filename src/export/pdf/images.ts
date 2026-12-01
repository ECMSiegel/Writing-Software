import type { PDFDocument, PDFImage, PDFPage } from "pdf-lib";
import type { AssetId } from "../../assets/types";
import type { Block, ImageBlockData } from "../document";

// Embeds every image once and returns the drawing helper.
export async function embedImages(pdf: PDFDocument, blocks: Block[]) {
  const embeddedImages = new Map<AssetId, PDFImage>();
  const imageBlocks = (b: Block): ImageBlockData[] => [
    ...(b.image ? [b.image] : []),
    ...(b.table?.rows.flatMap((row) =>
      row.flatMap((cell) => cell.blocks.flatMap(imageBlocks)),
    ) ?? []),
  ];
  for (const img of blocks.flatMap(imageBlocks)) {
    if (embeddedImages.has(img.assetId)) continue;
    embeddedImages.set(
      img.assetId,
      img.mime === "image/png"
        ? await pdf.embedPng(img.bytes)
        : await pdf.embedJpg(img.bytes),
    );
  }
  const drawImage = (page: PDFPage, img: ImageBlockData, x: number, y: number) =>
    page.drawImage(embeddedImages.get(img.assetId)!, {
      x,
      y,
      width: img.width,
      height: img.height,
    });
  return drawImage;
}
