import { describe, expect, it } from "vitest";
import type { Source } from "../types";
import { authors } from "./names";

const legacy = (...names: string[]): Source => ({ id: "n", kind: "book", title: "T", authors: names });
const people = (count: number): Source => ({
  id: "n", kind: "book", title: "T", authors: [],
  creators: Array.from({ length: count }, (_, i) => ({ role: "author", given: `G${i + 1}`, family: `F${i + 1}` })),
});

describe("legacy name suffixes", () => {
  for (const suffix of ["Jr.", "Sr.", "II", "III", "IV"]) {
    for (const written of [`Mary Smith ${suffix}`, `Mary Smith, ${suffix}`]) {
      it(`"${written}"`, () => {
        const s = legacy(written);
        expect(authors(s, true)).toBe(`Smith, Mary, ${suffix}`);
        expect(authors(s)).toBe(`Mary Smith ${suffix}`);
        expect(authors(s, false, true)).toBe("Smith");
      });
    }
  }
  it("a plain name is unchanged", () => {
    const s = legacy("Mary Smith");
    expect(authors(s, true)).toBe("Smith, Mary");
    expect(authors(s)).toBe("Mary Smith");
    expect(authors(s, false, true)).toBe("Smith");
  });
  it("a suffixed first author among two keeps the rest of the line", () => {
    expect(authors(legacy("Mary Smith Jr.", "Tom Lee"), true, false, "author", true)).toBe("Smith, Mary, Jr., and Tom Lee");
    expect(authors(legacy("Tom Lee", "Mary Smith Jr."), false, true)).toBe("Lee and Smith");
  });
});

describe("how many authors print", () => {
  it("two authors keep the comma-and in the bibliography only", () => {
    expect(authors(people(2), true, false, "author", true)).toBe("F1, G1, and G2 F2");
    expect(authors(people(2))).toBe("G1 F1 and G2 F2");
  });
  it("four to six authors keep the comma before the last", () => {
    expect(authors(people(4), true)).toBe("F1, G1, G2 F2, G3 F3, and G4 F4");
    expect(authors(people(6), true)).toBe("F1, G1, G2 F2, G3 F3, G4 F4, G5 F5, and G6 F6");
  });
  it("seven or more print the first three, then et al., with no and", () => {
    expect(authors(people(7), true)).toBe("F1, G1, G2 F2, G3 F3, et al.");
    expect(authors(people(12), true)).toBe("F1, G1, G2 F2, G3 F3, et al.");
    expect(authors(legacy("A One", "B Two", "C Three", "D Four", "E Five", "F Six", "G Seven"), true)).toBe("One, A, B Two, C Three, et al.");
  });
  it("notes with more than two authors use et al. after the first", () => {
    expect(authors(people(7))).toBe("G1 F1 et al.");
  });
});

describe("organisation creators", () => {
  it("an organisation or literal-only creator prints as one name", () => {
    const s: Source = { id: "o", kind: "book", title: "T", authors: [], creators: [{ role: "author", literal: "Harbor Trust", organization: true }] };
    expect(authors(s)).toBe("Harbor Trust");
    expect(authors(s, true)).toBe("Harbor Trust");
    expect(authors(s, false, true)).toBe("Harbor Trust");
  });
});

describe("a last name that holds a comma", () => {
  it("takes no \"and\" inside it in a bibliography", () => {
    const s: Source = { id: "c", kind: "book", title: "T", authors: [], creators: [
      { role: "author", given: "Ann", family: "Lee" }, { role: "author", given: "Bo", family: "Ray" }, { role: "author", literal: "Harbor Trust, Inc.", organization: true },
    ] };
    expect(authors(s, true)).toBe("Lee, Ann, Bo Ray, and Harbor Trust, Inc.");
  });
});
