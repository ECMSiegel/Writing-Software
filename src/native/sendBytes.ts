import { invoke } from "@tauri-apps/api/core";
import { toBase64 } from "../assets/assets";

/**
 * Calls a Mac command with a file's bytes as they are: as a list of numbers in JSON a large file would take
 * gigabytes on the way. The texts go beside them in headers, in base64 because a header takes only plain letters.
 */
export function sendBytes<T>(command: string, bytes: Uint8Array, texts: Record<string, string>): Promise<T> {
  const headers = Object.fromEntries(Object.entries(texts).map(([key, text]) => [key, toBase64(new TextEncoder().encode(text))]));
  return invoke<T>(command, bytes, { headers });
}
