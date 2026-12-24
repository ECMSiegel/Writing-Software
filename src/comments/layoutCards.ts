/**
 * The top of each comment card in a column (K8.6). `want`: the top that is level with its words.
 * `gap`: the space between cards (the caller reads `--space-2`). `floor`: the highest place any card may take,
 * the bottom of the column's fixed controls (0 when there are none).
 *
 * No card is chosen: each stands at its want, pushed down by the one above it. A card is chosen: it stands at its
 * want, the cards above it move up out of its way, those below move down. Cards above stop at the floor, and the
 * chosen card then moves down only as far as it must to stay clear of them.
 */
export function layoutCards(
  cards: { id: string; want: number; height: number }[],
  selectedId: string | null,
  gap: number,
  floor: number,
): Record<string, number> {
  const sorted = [...cards].sort((a, b) => a.want - b.want);
  const rest: number[] = [];
  let next = floor;
  for (const [i, card] of sorted.entries()) {
    rest[i] = Math.max(card.want, next);
    next = rest[i] + card.height + gap;
  }
  const tops = rest.slice();
  const s = sorted.findIndex((card) => card.id === selectedId);
  if (s >= 0) {
    // The lowest the chosen card must stand: under every card above it, packed against the floor.
    const packed = sorted.slice(0, s).reduce((at, card) => at + card.height + gap, floor);
    tops[s] = Math.max(sorted[s].want, packed);
    for (let i = s - 1; i >= 0; i--) tops[i] = Math.min(rest[i], tops[i + 1] - gap - sorted[i].height);
    for (let i = s + 1; i < sorted.length; i++) tops[i] = Math.max(sorted[i].want, tops[i - 1] + sorted[i - 1].height + gap);
  }
  return Object.fromEntries(sorted.map((card, i) => [card.id, tops[i]]));
}
