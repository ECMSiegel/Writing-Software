import { describe, expect, it } from "vitest";
import { layoutCards } from "./layoutCards";
// The widths are A6's and the caller's; this card types none of its own (K15.6).
import { CARD_MIN } from "../components/floating";
import { CARD_NEED, CARD_SLIM } from "../app/workspaceFit";

const card = (id: string, want: number, height = 50) => ({ id, want, height });

describe("layoutCards", () => {
  it("with no choice a card stands at its want, pushed down by the one above", () => {
    expect(layoutCards([card("a", 0, 100), card("b", 50, 100), card("c", 400, 60)], null, 10, 0)).toEqual({ a: 0, b: 110, c: 400 });
  });

  it("the chosen card is exact when it fits, and the cards above move up out of its way", () => {
    expect(layoutCards([card("a", 160), card("b", 200)], "b", 10, 0)).toEqual({ a: 140, b: 200 });
  });

  it("the cards below the chosen one are pushed down", () => {
    expect(layoutCards([card("a", 0), card("b", 30), card("c", 60)], "a", 10, 0)).toEqual({ a: 0, b: 60, c: 120 });
  });

  it("no top is under the floor: a chosen card wanted at 0 with floor 80 stands at 80", () => {
    expect(layoutCards([card("x", 0)], "x", 10, 80)).toEqual({ x: 80 });
    expect(layoutCards([card("x", 0)], null, 10, 80)).toEqual({ x: 80 });
  });

  it("cards above stop at the floor and the chosen card moves down only as far as needed", () => {
    expect(layoutCards([card("a", 200), card("b", 200, 40)], "b", 10, 150)).toEqual({ a: 150, b: 210 });
  });

  it("order is kept and nothing overlaps, whichever card is chosen", () => {
    const cards = [card("a", 20, 90), card("b", 40, 30), card("c", 45, 120), card("d", 300, 70), card("e", 310, 80)];
    for (const chosen of [null, ...cards.map((c) => c.id)]) {
      const tops = layoutCards(cards, chosen, 8, 30);
      for (let i = 0; i + 1 < cards.length; i++) expect(tops[cards[i].id] + cards[i].height + 8).toBeLessThanOrEqual(tops[cards[i + 1].id]);
      expect(Math.min(...Object.values(tops))).toBeGreaterThanOrEqual(30);
    }
  });

  it("changes nothing it reads", () => {
    const cards = [card("b", 50), card("a", 0)];
    layoutCards(cards, "a", 10, 0);
    expect(cards).toEqual([card("b", 50), card("a", 0)]);
  });

  it("100 cards lay out under 5 ms", () => {
    const cards = Array.from({ length: 100 }, (_, i) => card(`c${i}`, i * 30, 60 + (i % 5) * 10));
    const start = performance.now();
    layoutCards(cards, "c40", 8, 90);
    expect(performance.now() - start).toBeLessThan(5);
  });

  it("the two card widths and the two rooms agree", () => {
    expect(CARD_NEED.wide - CARD_NEED.slim).toBe(CARD_MIN - CARD_SLIM);
  });
});
