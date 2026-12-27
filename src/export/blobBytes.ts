const PIECE = 16 * 1024 * 1024;

/** The bytes of a file just made, read in pieces: WebKit (the Mac app, Safari) refuses to read more than 100 MiB in one go. */
export async function blobBytes(blob: Blob) {
  const bytes = new Uint8Array(blob.size);
  for (let at = 0; at < blob.size; at += PIECE)
    bytes.set(new Uint8Array(await blob.slice(at, at + PIECE).arrayBuffer()), at);
  return bytes;
}
