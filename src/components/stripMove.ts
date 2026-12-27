/** Left/Right (wrapping), Home and End inside a row of buttons; null for any other key. */
export function stripMove(key: string, at: number, count: number): number | null {
  if (!count) return null;
  if (key === "ArrowRight") return (at + 1) % count;
  if (key === "ArrowLeft") return (at - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}
