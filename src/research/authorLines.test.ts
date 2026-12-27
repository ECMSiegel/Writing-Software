import { describe, expect, it } from "vitest";
import { asPerson, authorsTyped, carriedAuthor } from "./authorLines";
import type { SourceCreator } from "./types";

const person = (given: string, family: string, more: object = {}): SourceCreator => ({ role: "author", given, family, ...more });
const WHO: SourceCreator = { role: "author", literal: "World Health Organization", organization: true };
const RAY: SourceCreator = { role: "editor", given: "Bo", family: "Ray" };
const held = { authors: ["Gabriel García Márquez", "World Health Organization"], creators: [person("Gabriel", "García Márquez"), RAY, WHO] };

describe("the Authors box of a source whose authors are kept in parts", () => {
  it("writes only lines where there are no parts", () => {
    expect(authorsTyped({ authors: ["A B"], creators: [RAY] }, ["A C"])).toEqual({ authors: ["A C"] });
  });

  it("a letter mended in either half keeps the two halves apart; editors stay", () => {
    expect(authorsTyped(held, ["Gabrielle García Márquez", "World Health Organization"]).creators).toEqual([person("Gabrielle", "García Márquez"), WHO, RAY]);
    expect(authorsTyped(held, ["Gabriel García Marquez", "World Health Organization"]).creators).toEqual([person("Gabriel", "García Marquez"), WHO, RAY]);
    expect(authorsTyped(held, ["Gabriel García Márquez", "World Health Organisation"]).creators).toEqual([held.creators[0], { ...WHO, literal: "World Health Organisation" }, RAY]);
  });

  it("one half taken out and typed again: the other half is still what it was", () => {
    for (const [line, given, family] of [["García Márquez", "", "García Márquez"], ["Gabriel", "Gabriel", ""]]) {
      const without = authorsTyped({ authors: ["Gabriel García Márquez"], creators: [held.creators[0]] }, [line]);
      expect(without.creators).toEqual([{ role: "author", ...(given ? { given } : {}), family }]);
      const [first, last] = given ? ["Gabriel", "Marsé Roca"] : ["Juan", "García Márquez"];
      expect(authorsTyped(without, [`${first} ${last}`]).creators).toEqual([person(first, last)]);
    }
  });

  it("a line taken away, put in or moved: the others keep their parts", () => {
    expect(authorsTyped(held, ["World Health Organization"]).creators).toEqual([WHO, RAY]);
    expect(authorsTyped(held, ["World Health Organization", "Gabriel García Márquez"]).creators).toEqual([WHO, held.creators[0], RAY]);
    let source = authorsTyped(held, [...held.authors, ""]);
    for (const line of ["A", "Ada", "Ada ", "Ada L", "Ada Lovelace"]) source = authorsTyped(source, [...held.authors, line]);
    expect(source.creators).toEqual([held.creators[0], WHO, person("Ada", "Lovelace"), RAY]);
    expect(authorsTyped(source, [""])).toEqual({ authors: [""], creators: [RAY] });
  });

  it("a suffix stays, whether the line shows it or not", () => {
    const king = person("Martin Luther", "King", { suffix: "Jr." });
    expect(authorsTyped({ authors: ["Martin Luther King"], creators: [king] }, ["Martin Luter King"]).creators).toEqual([{ ...king, given: "Martin Luter" }]);
    expect(authorsTyped({ authors: ["Martin Luther King Jr."], creators: [king] }, ["Martin Luter King Jr."]).creators).toEqual([{ ...king, given: "Martin Luter" }]);
    expect(authorsTyped({ authors: ["Martin Luther King Jr."], creators: [king] }, ["Martin Luther King"]).creators).toEqual([person("Martin Luther", "King")]);
  });

  it("typed letter by letter, a middle name or initial never joins the family name", () => {
    const typed = (start: typeof held, before: string[], line: string, after: string[] = []) =>
      Array.from(line).reduce((source, _, i) => ({ ...source, ...authorsTyped(source, [...before, line.slice(0, i + 1), ...after]) as typeof held }), start);
    const cruz = { authors: ["Ana de la Cruz"], creators: [person("Ana", "de la Cruz")] };
    expect(typed(cruz, cruz.authors, "John Q. Public").creators).toEqual([cruz.creators[0], person("John Q.", "Public")]);
    expect(typed(cruz, [], "J. R. R. Tolkien", cruz.authors).creators).toEqual([person("J. R. R.", "Tolkien"), cruz.creators[0]]);
    expect(typed(cruz, [], "Martin Luther King Jr.").creators).toEqual([person("Martin Luther", "King", { suffix: "Jr." })]);
  });

  it("a line that does not say the name kept in parts (0.7.0 changed the line alone) is what counts once the box is used", () => {
    const old = { authors: ["Bob Bird"], creators: [person("Al", "Old")] };
    expect(authorsTyped(old, ["Bob Bird", "Cy Dee"]).creators).toEqual([person("Bob", "Bird"), person("Cy", "Dee")]);
  });

  it("an empty row of the full form does not cost the others their parts", () => {
    const source = { authors: ["Ana de la Cruz"], creators: [person("Ana", "de la Cruz"), { role: "author", literal: "", organization: true }] };
    expect(authorsTyped(source, ["Anna de la Cruz"]).creators).toEqual([person("Anna", "de la Cruz")]);
  });

  it("cleared or typed over, then undone in the box: the name is what it was; typed again letter by letter it is read anew", () => {
    const cruz = { authors: ["Ana de la Cruz"], creators: [person("Ana", "de la Cruz"), RAY] };
    for (const steps of [[""], ["B", "Bo", "Bob", "Bo", "B"]]) {
      const seen = new Map<string, SourceCreator>();
      const write = (source: ReturnType<typeof authorsTyped>, line: string) => ({ ...source, ...authorsTyped(source, [line], seen) });
      expect(write(steps.reduce(write, cruz), "Ana de la Cruz").creators).toEqual(cruz.creators);
    }
    const seen = new Map<string, SourceCreator>();
    let bob: ReturnType<typeof authorsTyped> = { authors: ["Bob Bird"], creators: [{ role: "author", literal: "Bob Bird" }] };
    for (const line of ["", "B", "Bo", "Bob", "Bob ", "Bob B", "Bob Bi", "Bob Bir", "Bob Bird"]) bob = { ...bob, ...authorsTyped(bob, [line], seen) };
    expect(bob).toEqual({ authors: ["Bob Bird"], creators: [] });
  });
});

describe("a line of the Authors box carried into an author row", () => {
  it("is the person both styles already print it as", () => {
    expect(carriedAuthor("Amy Lee")).toEqual(person("Amy", "Lee"));
    expect(carriedAuthor("Martin Luther King Jr.")).toEqual(person("Martin Luther", "King", { suffix: "Jr." }));
    expect(carriedAuthor("Mary Smith, III")).toEqual(person("Mary", "Smith", { suffix: "III" }));
  });
  it("stays as written where no split is sure: one word, or a comma of its own", () => {
    for (const line of ["Aristotle", "University of California, Berkeley", "Lee, Amy"])
      expect(carriedAuthor(line)).toEqual({ role: "author", literal: line });
  });
});

describe("asPerson", () => {
  const split = (literal: string) => asPerson({ role: "author", literal });
  it("reads a comma as the family name written first, and a suffix as a suffix", () => {
    expect(split("Lee, Amy")).toEqual(person("Amy", "Lee"));
    expect(split("Smith, John Jr.")).toEqual(person("John", "Smith", { suffix: "Jr." }));
    expect(split("Mary Smith, III")).toEqual(person("Mary", "Smith", { suffix: "III" }));
    expect(split("Amy Lee")).toEqual(person("Amy", "Lee"));
  });
});
