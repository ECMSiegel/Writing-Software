import { describe, expect, it } from "vitest";
import { placeCards, visibleCards } from "./visibleCards";

const card = (id: string, top: number, height = 50) => ({ id, top, height });

describe("visibleCards", () => {
  it("takes what touches the pane, one pane above and one below", () => {
    const cards = [card("far above", 100), card("above", 400), card("in", 800), card("below", 1400), card("far below", 1600)];
    expect([...visibleCards(cards, 700, 400)]).toEqual(["above", "in", "below"]);
  });

  it("the edges: a card that ends or begins on the line is drawn, one pixel further it is not", () => {
    // Pane 1000 to 1200: drawn from 800 to 1400.
    expect([...visibleCards([card("a", 750), card("b", 749)], 1000, 200)]).toEqual(["a"]);
    expect([...visibleCards([card("a", 1400), card("b", 1401)], 1000, 200)]).toEqual(["a"]);
  });

  it("a card taller than all of it is drawn", () => {
    expect(visibleCards([card("tall", 0, 9000)], 4000, 100).has("tall")).toBe(true);
  });
});

describe("placeCards", () => {
  const cards = [{ id: "a", want: 0, height: 50 }, { id: "b", want: 500, height: 50 }, { id: "c", want: 560, height: 50 }, { id: "d", want: 2000, height: 50 }];

  it("with nothing held it is layoutCards", () => {
    expect(placeCards(cards, null, 8, 20, null)).toEqual({ a: 20, b: 500, c: 560, d: 2000 });
  });

  it("what is held is free of every card: those above it stay, those it would cover go under it", () => {
    expect(placeCards(cards, null, 8, 20, { top: 520, height: 100 })).toEqual({ a: 20, b: 628, c: 686, d: 2000 });
  });

  it("many cards above do not push it: they are out of the pane", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: String(i), want: 0, height: 50 }));
    const tops = placeCards(many, null, 8, 0, { top: 300, height: 100 });
    for (const top of Object.values(tops)) expect(top + 50 + 8 <= 300 || top >= 408).toBe(true);
  });

  it("the chosen card is level with its words though more cards belong above it than fit there: the rest go on under it", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: String(i), want: 120, height: 50 }));
    const tops = placeCards(many, "29", 8, 0, null);
    expect(tops["29"]).toBe(120);
    const others = Object.entries(tops).filter(([id]) => id !== "29").map(([, top]) => top).sort((a, b) => a - b);
    expect(others[0]).toBe(178);
    for (const [i, top] of others.entries()) if (i) expect(top - others[i - 1]).toBeGreaterThanOrEqual(58);
    // Never over the fixed controls.
    expect(placeCards(many, "29", 8, 200, null)["29"]).toBe(200);
  });

  it("a chosen card with room above it moves those cards up and stays level", () => {
    expect(placeCards(cards, "c", 8, 20, null)).toEqual({ a: 20, b: 500, c: 560, d: 2000 });
    const close = [{ id: "a", want: 500, height: 50 }, { id: "b", want: 510, height: 50 }, { id: "c", want: 520, height: 50 }];
    expect(placeCards(close, "c", 8, 0, null)).toEqual({ a: 404, b: 462, c: 520 });
  });
});
