import { damaged, LIMITS, NOT_OURS } from "./manifest";

/**
 * Every name in the zip's own list (its central directory), in order. The zip library keeps only the last of two
 * entries with one name, so only this sees that a file holds two. Zip64, locked entries, other packing methods and
 * bytes between the list and its end record are refused: a complete project file never has them.
 */
export function zipNames(bytes: Uint8Array): string[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const refuse = () => new Error(NOT_OURS);
  // The end record is 22 bytes and a comment of up to 65,535, at the very end.
  let end = bytes.length - 22;
  while (end >= 0 && end >= bytes.length - 22 - 0xffff && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0 || view.getUint32(end, true) !== 0x06054b50 || end + 22 + view.getUint16(end + 20, true) !== bytes.length)
    throw refuse();
  const count = view.getUint16(end + 10, true);
  const size = view.getUint32(end + 12, true);
  let at = view.getUint32(end + 16, true);
  if (view.getUint16(end + 4, true) || view.getUint16(end + 6, true) || view.getUint16(end + 8, true) !== count ||
    count === 0xffff || at + size !== end)
    throw refuse();
  // Refused by the count before any name is decoded; below, never more are decoded than it says.
  if (count > LIMITS.entries) throw damaged("it holds too many files");
  const names: string[] = [];
  while (at < end) {
    if (names.length === count || at + 46 > end || view.getUint32(at, true) !== 0x02014b50) throw refuse();
    const method = view.getUint16(at + 10, true);
    if (view.getUint16(at + 8, true) & 1 || (method !== 0 && method !== 8)) throw refuse();
    const length = view.getUint16(at + 28, true);
    const next = at + 46 + length + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (next > end) throw refuse();
    names.push(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + length)));
    at = next;
  }
  if (names.length !== count) throw refuse();
  return names;
}
