import { describe, expect, it } from "vitest";
import { readSourceFile } from "./AddSource";

const textFile = (name: string, text: string) => new File([text], name, { type: "text/plain" });

const csl = JSON.stringify([
  { id: "a", type: "book", title: "A Book", author: [{ family: "Doe", given: "J" }], issued: { "date-parts": [[2001]] } },
]);

describe("readSourceFile", () => {
  it("reads each supported format and says which one it was", async () => {
    expect((await readSourceFile(textFile("x.json", csl), [])).format).toBe("csl");
    expect((await readSourceFile(textFile("x.bib", "@book{a, title={A Book}, year={2001}}"), [])).format).toBe("bibtex");
    expect((await readSourceFile(textFile("x.ris", "TY  - BOOK\nTI  - A Book\nER  - \n"), [])).format).toBe("ris");
    expect((await readSourceFile(textFile("x.enw", "%0 Book\n%T A Book\n%D 2001\n"), [])).format).toBe("endnote");
    const endnoteXml = "<xml><records><record><ref-type name=\"Book\">6</ref-type><titles><title>Public Health</title></titles><dates><year>2020</year></dates></record></records></xml>";
    expect((await readSourceFile(textFile("x.xml", endnoteXml), [])).format).toBe("endnote");
  });

  it("refuses another file type with the message the picker shows today", async () => {
    await expect(readSourceFile(textFile("x.txt", "hello"), [])).rejects.toThrow(
      "Choose a .json, .bib, .bibtex, .ris, .enw or .xml file.",
    );
  });

  it("refuses a file over 5 MB with the message the picker shows today", async () => {
    const big = new File([new Uint8Array(6 * 1024 * 1024)], "big.json", { type: "application/json" });
    await expect(readSourceFile(big, [])).rejects.toThrow("Choose a file no larger than 5 MB.");
  });
});
