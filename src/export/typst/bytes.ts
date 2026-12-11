/** Bytes as standard padded base64 (what the Tauri command `typst_pdf` reads). Works in pieces of 32,768 bytes so a big picture does not overflow the call stack. */
export function bytesToBase64(bytes: Uint8Array): string {
  const pieces: string[] = [];
  for (let i = 0; i < bytes.length; i += 32_768) {
    pieces.push(String.fromCharCode(...bytes.subarray(i, i + 32_768)));
  }
  return btoa(pieces.join(""));
}
