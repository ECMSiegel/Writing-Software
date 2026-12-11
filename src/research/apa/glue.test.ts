import { describe, expect, it } from "vitest";
import type { CitationPart } from "../chicago/types";
import { dropRetrieved, narrativeParts, orderByList, sortTitleLed, titleSortKey } from "./glue";

const plain = (parts: CitationPart[] | undefined) => parts?.map((p) => (p.italic ? `*${p.text}*` : p.text)).join("");

describe("glue (b): orderByList", () => {
  it("puts cluster items in the order of the reference list", () => {
    const items = [{ id: "okafor" }, { id: "brandt-b" }, { id: "brandt-a" }];
    expect(orderByList(items, ["brandt-a", "brandt-b", "okafor"]).map((i) => i.id)).toEqual(["brandt-a", "brandt-b", "okafor"]);
  });
  it("keeps the order of items the list does not know, after the known ones", () => {
    const items = [{ id: "x" }, { id: "b" }, { id: "y" }, { id: "a" }];
    expect(orderByList(items, ["a", "b"]).map((i) => i.id)).toEqual(["a", "b", "x", "y"]);
  });
  it("keeps the order of the same source cited twice", () => {
    const items = [{ id: "a", locator: "1" }, { id: "a", locator: "2" }];
    expect(orderByList(items, ["a"])).toEqual(items);
  });
  it("does not change the list it is given", () => {
    const items = [{ id: "b" }, { id: "a" }];
    orderByList(items, ["a", "b"]);
    expect(items.map((i) => i.id)).toEqual(["b", "a"]);
  });
});

describe("glue (c): dropRetrieved", () => {
  it("removes 'Retrieved' directly before a web address", () => {
    expect(dropRetrieved("Brandt, I. (n.d.). <i>Walls</i>. Guides. Retrieved https://example.org/walls")).toBe(
      "Brandt, I. (n.d.). <i>Walls</i>. Guides. https://example.org/walls",
    );
    expect(dropRetrieved("A. Retrieved http://example.org")).toBe("A. http://example.org");
  });
  it("keeps a retrieval date", () => {
    const text = "Network. (n.d.). <i>Frost</i>. Retrieved August 3, 2023, from https://example.org/frost";
    expect(dropRetrieved(text)).toBe(text);
  });
  it("leaves text without the word alone", () => {
    expect(dropRetrieved("Okafor, T. (2019). Tidal. https://doi.org/10.1/x")).toBe("Okafor, T. (2019). Tidal. https://doi.org/10.1/x");
  });
});

describe("glue (a): narrativeParts", () => {
  const p = (text: string, italic = false): CitationPart => (italic ? { text, italic: true } : { text });
  it("moves the date into brackets after the name", () => {
    expect(plain(narrativeParts([p("(Okafor, 2019)")]))).toBe("Okafor (2019)");
  });
  it("keeps a locator inside the brackets", () => {
    expect(plain(narrativeParts([p("(Okafor, 2019, p. 104)")]))).toBe("Okafor (2019, p. 104)");
  });
  it("turns & into and in author names", () => {
    expect(plain(narrativeParts([p("(Okafor & Lindqvist, 2020)")]))).toBe("Okafor and Lindqvist (2020)");
    expect(plain(narrativeParts([p("(Okafor et al., 2021)")]))).toBe("Okafor et al. (2021)");
  });
  it.each([
    ["(Brandt, n.d.)", "Brandt (n.d.)"],
    ["(Brandt, n.d.-b)", "Brandt (n.d.-b)"],
    ["(Nakamura, in press)", "Nakamura (in press)"],
    ["(Brandt, 2018a)", "Brandt (2018a)"],
    ["(Marchand, 1931/2008)", "Marchand (1931/2008)"],
    ["(L. Voss, personal communication, October 5, 2020)", "L. Voss (personal communication, October 5, 2020)"],
  ])("%s", (input, out) => {
    expect(plain(narrativeParts([p(input)]))).toBe(out);
  });
  it("keeps the italics of a title that stands for the author", () => {
    const out = narrativeParts([p("("), p("Handbook of Rural Beekeeping", true), p(", 2015)")]);
    expect(out).toEqual([{ text: "Handbook of Rural Beekeeping", italic: true }, { text: " (2015)" }]);
  });
  it("keeps the quotation marks of a title and moves the comma out", () => {
    expect(plain(narrativeParts([p("(“Winter Feeding of Backyard Birds,” 2017)")]))).toBe("“Winter Feeding of Backyard Birds” (2017)");
  });
  it("does not turn & into and inside a title", () => {
    expect(plain(narrativeParts([p("(“Cats & Dogs,” 2017)")]))).toBe("“Cats & Dogs” (2017)");
    expect(plain(narrativeParts([p("("), p("Cats & Dogs", true), p(", 2017)")]))).toBe("*Cats & Dogs* (2017)");
  });
  it("a title with a year inside it is not split there", () => {
    expect(plain(narrativeParts([p("(Why 2020 Matters, 2020)")]))).toBe("Why 2020 Matters (2020)");
  });
  it("gives undefined when the text is not a bracketed name and date", () => {
    expect(narrativeParts([p("Okafor, 2019")])).toBeUndefined();
    expect(narrativeParts([p("(Okafor)")])).toBeUndefined();
    expect(narrativeParts([])).toBeUndefined();
  });
  it("does not change the parts it is given", () => {
    const input = [p("(Okafor & Lindqvist, 2020)")];
    narrativeParts(input);
    expect(input).toEqual([{ text: "(Okafor & Lindqvist, 2020)" }]);
  });
});

describe("glue (d): sortTitleLed", () => {
  const entry = (text: string, titleLed = false) => ({ text, titleLed });
  it("titleSortKey skips a leading article, case and punctuation", () => {
    expect(titleSortKey("The apple wall. (2020).")).toBe("apple wall. (2020).");
    expect(titleSortKey("An Orchard")).toBe("orchard");
    expect(titleSortKey("A tide book")).toBe("tide book");
    expect(titleSortKey("“The Winter”")).toBe("winter”");
    expect(titleSortKey("Another book")).toBe("another book");
  });
  it("moves a title-led entry to where its title without the article belongs", () => {
    const sorted = sortTitleLed([
      entry("Ames, Z. (2011)."),
      entry("Brandt, I. (n.d.)."),
      entry("Okafor, T. (2019)."),
      entry("The apple wall. (2020).", true),
      entry("Zebra grass. (2020).", true),
      entry("Moss beds. (2020).", true),
    ]);
    expect(sorted.map((e) => e.text.slice(0, 5))).toEqual(["Ames,", "The a", "Brand", "Moss ", "Okafo", "Zebra"]);
  });
  it("entries that start with a creator keep the engine's order", () => {
    const entries = [entry("Okafor, T. (2019)."), entry("Okafor, T. (2017)."), entry("Okafor, T. (n.d.).")];
    expect(sortTitleLed(entries)).toEqual(entries);
  });
  it("with no title-led entry the same list comes back", () => {
    const entries = [entry("B"), entry("A")];
    expect(sortTitleLed(entries)).toBe(entries);
  });
  it("title-led entries alone are sorted without their articles", () => {
    expect(sortTitleLed([entry("The tide book", true), entry("A field guide", true), entry("Beans", true)]).map((e) => e.text)).toEqual([
      "Beans",
      "A field guide",
      "The tide book",
    ]);
  });
  it("title-led entries after every creator come last", () => {
    const sorted = sortTitleLed([entry("Okafor, T."), entry("The zebra", true)]);
    expect(sorted.map((e) => e.text)).toEqual(["Okafor, T.", "The zebra"]);
  });
});
