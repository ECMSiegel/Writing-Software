import { describe, expect, it } from "vitest";
import { COLOUR_NAMES, COLOURS } from "../editor/colours";
import { cssColourToHex, pastedHighlightSwatch, pastedTextSwatch } from "./colours";

describe("cssColourToHex", () => {
  it.each([
    ["#FF0000", "#ff0000"], ["#f00", "#ff0000"], ["rgb(255, 0, 0)", "#ff0000"], ["rgb(255 0 0 / 50%)", "#ff0000"],
    ["rgba(0,128,0,0.5)", "#008000"], ["rgb(100%, 0%, 0%)", "#ff0000"], [" Yellow ", "#ffff00"], ["aqua", "#00ffff"],
  ])("%s is %s", (value, hex) => expect(cssColourToHex(value)).toBe(hex));

  it.each(["", "windowtext", "inherit", "transparent", "rgba(0, 0, 0, 0)", "rgb(1, 2)", "#12345", "url(x)", "var(--a)", "constructor"])(
    "%s is no colour",
    (value) => expect(cssColourToHex(value)).toBeNull(),
  );
});

describe("the swatches of a paste", () => {
  it("text takes the Word import's choice: black, white and grey have none", () => {
    expect(pastedTextSwatch("#ff0000")).toBe("red");
    expect(pastedTextSwatch("red")).toBe("red");
    expect(pastedTextSwatch("rgb(5, 99, 193)")).toBe("blue");
    for (const value of ["black", "white", "#808080", "rgb(32, 33, 34)", "windowtext"]) expect(pastedTextSwatch(value), value).toBeNull();
  });

  it("yellow, of Word and of Google Docs, is the yellow highlight", () => {
    expect(pastedHighlightSwatch("#ffff00")).toBe("yellow");
    expect(pastedHighlightSwatch("yellow")).toBe("yellow");
    expect(pastedHighlightSwatch("rgb(255, 255, 0)")).toBe("yellow");
  });

  it("the full colours of Word's highlighter keep their names", () => {
    const word = { red: "red", lime: "green", green: "green", aqua: "teal", blue: "blue", fuchsia: "pink", maroon: "red", navy: "blue", teal: "teal", purple: "purple", olive: "yellow", orange: "orange" };
    for (const [value, name] of Object.entries(word)) expect(pastedHighlightSwatch(value), value).toBe(name);
  });

  it("every swatch of the app is itself again", () => {
    for (const name of COLOUR_NAMES) {
      expect(pastedHighlightSwatch(COLOURS[name].highlight.light), name).toBe(name);
      expect(pastedTextSwatch(COLOURS[name].text.light), name).toBe(name);
    }
  });

  it("white, near white, greys, black and page backgrounds are no highlight", () => {
    for (const value of ["#ffffff", "white", "#fefefe", "#fdf6e3", "#f6f8fa", "#d9d9d9", "black", "#282c34", "#1e293b", "transparent"])
      expect(pastedHighlightSwatch(value), value).toBeNull();
  });

  it.each(COLOUR_NAMES)("%s, as a page of ours writes it, is itself again", (name) => {
    const { text, highlight } = COLOURS[name];
    expect(pastedTextSwatch(`light-dark(${text.light}, ${text.dark})`)).toBe(name);
    expect(pastedHighlightSwatch(highlight.light)).toBe(name);
  });
});
