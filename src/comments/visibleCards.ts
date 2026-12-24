import { layoutCards } from "./layoutCards";

/** The cards to draw (K8.1): those that touch the visible pane, one pane above it or one below. */
export function visibleCards(cards: { id: string; top: number; height: number }[], scrollTop: number, clientHeight: number): Set<string> {
  const from = scrollTop - clientHeight;
  const to = scrollTop + 2 * clientHeight;
  return new Set(cards.filter((c) => c.top <= to && c.top + c.height >= from).map((c) => c.id));
}

/**
 * The top of every card beside its words, where `held` is what stands at the top of the pane (the chosen comment
 * that has no words, K8.3). Cards that end above it stay where they are; the others go on under it. So they do round
 * a chosen card with more cards above it than fit there: it is always level with its words.
 */
export function placeCards(
  cards: { id: string; want: number; height: number }[],
  chosen: string | null,
  gap: number,
  floor: number,
  held: { top: number; height: number } | null,
): Record<string, number> {
  if (!held) {
    const tops = layoutCards(cards, chosen, gap, floor);
    const card = cards.find((c) => c.id === chosen);
    if (!card || tops[card.id] <= Math.max(card.want, floor)) return tops;
    const top = Math.max(card.want, floor);
    return { ...placeCards(cards.filter((c) => c !== card), null, gap, floor, { top, height: card.height }), [card.id]: top };
  }
  const rest = layoutCards(cards, null, gap, floor);
  const under = cards.filter((c) => rest[c.id] + c.height + gap > held.top);
  return { ...rest, ...layoutCards(under, chosen, gap, held.top + held.height + gap) };
}
