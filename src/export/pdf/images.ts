import type { PDFDocument, PDFImage, PDFPage } from "pdf-lib";
import type { AssetId } from "../../assets/types";
import { allBlocks, type Block, type ImageBlockData } from "../document";

// Embeds every image once and returns the drawing helper.
export async function embedImages(pdf: PDFDocument, blocks: Block[]) {
  const embeddedImages = new Map<AssetId, PDFImage>();
  for (const { image: img } of allBlocks(blocks)) {
    if (!img || embeddedImages.has(img.assetId)) continue;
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
