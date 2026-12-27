import { MAX_COMPRESSION_RATIO } from "../import/importLimits";
import { blobBytes } from "./blobBytes";

/** What the loader knows of an entry before it is unpacked. */
type Sizes = { _data?: { compressedSize: number; uncompressedSize: number } };

/**
 * A zip this app has written, with any entry that packs tighter than an import takes stored as it is: the app must be
 * able to open its own file again. Any other file is given back itself.
 */
export async function reopenable(packed: Blob): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(await blobBytes(packed));
  const tight = Object.values(zip.files).filter((file) => {
    const sizes = (file as unknown as Sizes)._data;
    return !file.dir && !!sizes && sizes.uncompressedSize > sizes.compressedSize * MAX_COMPRESSION_RATIO;
  });
  if (!tight.length) return packed;
  for (const file of tight) zip.file(file.name, await file.async("uint8array"), { compression: "STORE" });
  return zip.generateAsync({ type: "blob", compression: "DEFLATE", mimeType: packed.type });
}
