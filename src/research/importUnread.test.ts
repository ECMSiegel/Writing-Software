// the RIS and EndNote readers do not read some fields yet; the preview says once which kinds this file held.
import { describe, expect, it } from "vitest";
import type { CslImportResult } from "./cslImport";
import { parseEndnoteXml } from "./endnoteImport";
import { parseEnw } from "./enwImport";
import { parseRis } from "./risImport";

const said = (kinds: string) => [`Not read from this file: ${kinds}. Add what you need to the sources after importing.`];
const xml = (body: string, type = "Book") =>
  `<?xml version="1.0"?><xml><records><record><ref-type name="${type}">6</ref-type>${body}</record></records></xml>`;
const xmlTitle = "<titles><title><style>Kept</style></title></titles>";

describe("page numbers written with two hyphens", () => {
  it("are one dash from RIS, EndNote's tagged text and EndNote XML", () => {
    const read = [
      parseRis("TY  - JOUR\nTI  - T\nSP  - 12--15\nER  - \n", []),
      parseEnw("%0 Journal Article\n%T T\n%P 12--15\n", []),
      parseEndnoteXml(xml(`${xmlTitle}<pages>12 -- 15</pages>`, "Journal Article"), []),
    ];
    expect(read.map((result) => result.sources[0].pages)).toEqual(["12–15", "12–15", "12–15"]);
  });
  it("are one dash in every range of a list", () => {
    const read = [
      parseRis("TY  - JOUR\nTI  - T\nSP  - 12--15, 20--25\nER  - \n", []),
      parseEnw("%0 Journal Article\n%T T\n%P 12--15, 20--25\n", []),
      parseEndnoteXml(xml(`${xmlTitle}<pages>12--15, 20--25</pages>`, "Journal Article"), []),
    ];
    expect(read.map((result) => result.sources[0].pages)).toEqual(["12–15, 20–25", "12–15, 20–25", "12–15, 20–25"]);
    // A page that has a hyphen in its own number keeps it.
    expect(parseRis("TY  - JOUR\nTI  - T\nSP  - 12--15, B-3\nER  - \n", []).sources[0].pages).toBe("12–15, B-3");
  });
});

describe("a source file says which kinds of fields were not read", () => {
  it("RIS: every kind, once, however many records hold it", () => {
    const record = `TY  - BOOK
TI  - The Second Sex: a very long title that
goes on in a second line
AU  - Beauvoir, Simone de
A4  - Borde, Constance
ET  - 2nd ed.
PY  - 2011/03/12/
Y2  - 2024/05/06/
ER  - 
`;
    const result = parseRis(record + record.replace("Sex", "Wave"), []);
    expect(result.sources).toHaveLength(2);
    expect(result.warnings).toEqual(said("edition, translator or series editor, full date, date of access, the second line of a title"));
  });

  it("EndNote's tagged text: the same kinds", () => {
    const { warnings } = parseEnw("%0 Book\n%T The Second Sex: a long title that\ngoes on\n%? Borde, Constance\n%7 2nd\n%8 March 12\n%D 2011\n%[ 2024-05-06\n", []);
    expect(warnings).toEqual(said("edition, translator or series editor, full date, date of access, the second line of a title"));
    expect(parseEnw("%0 Book\n%T Kept\n%Y Serial, Ed\n", []).warnings).toEqual(said("translator or series editor"));
  });

  it("EndNote XML: the same kinds, and a journal named only among the periodicals", () => {
    const { warnings } = parseEndnoteXml(xml(`<contributors><subsidiary-authors><author><style>Borde, Constance</style></author></subsidiary-authors></contributors>${xmlTitle}
      <edition><style>2nd</style></edition><dates><year>2011</year><pub-dates><date>Mar 12</date></pub-dates></dates><access-date>2024-05-06</access-date>`), []);
    expect(warnings).toEqual(said("edition, translator or series editor, full date, date of access"));
    const journal = parseEndnoteXml(xml(`${xmlTitle}<periodical><full-title>Mind</full-title></periodical>`, "Journal Article"), []);
    expect(journal.warnings).toEqual(said("journal name"));
    // EndNote's Secondary Author of a book is the series editor, which is left out.
    const series = parseEndnoteXml(xml(`<contributors><secondary-authors><author>Serial, Ed</author></secondary-authors></contributors>${xmlTitle}`), []);
    expect(series.warnings).toEqual(said("translator or series editor"));
  });

  it("says nothing for a file that was read whole", () => {
    const quiet = (result: CslImportResult) => expect(result.warnings).toEqual([]);
    quiet(parseRis("TY  - BOOK\nTI  - Kept\nPY  - 2011///\nDA  - 2011\nY2  - ///\nAB  - One line\nand another\n\nER  - \n", []));
    // The "edition" of a journal article is the day it stood online first, which no note prints.
    quiet(parseRis("TY  - JOUR\nTI  - Kept\nET  - 2012/05/03\nPY  - 2012\nER  - \n", []));
    quiet(parseEnw("%0 Journal Article\n%T Kept\n%J Mind\n%7 2012/05/03\n%D 2012\n", []));
    quiet(parseEndnoteXml(xml(`${xmlTitle.replace("</titles>", "<secondary-title>Mind</secondary-title></titles>")}<periodical><full-title>Mind</full-title></periodical>
      <edition>2012/05/03</edition><dates><year>2012</year><pub-dates><date>2012</date></pub-dates></dates>`, "Journal Article"), []));
  });

  it("says nothing of a date that holds no more than the year, nor of a tag with nothing after it", () => {
    for (const date of ["n.d.", "(n. d.)", "2011/00/00", "0000/00/00"]) {
      expect(parseRis(`TY  - BOOK\nTI  - Kept\nPY  - ${date}\nER  - \n`, []).warnings).toEqual([]);
      expect(parseEnw(`%0 Book\n%T Kept\n%D ${date}\n`, []).warnings).toEqual([]);
    }
    expect(parseEnw("%0 Book\n%T Kept\n%J\n%7\n%D 2011\n", []).warnings).toEqual([]);
    for (const date of ["2011/10/00", "2011 Jan", "2011-2012"])
      expect(parseEnw(`%0 Book\n%T Kept\n%D ${date}\n`, []).warnings).toEqual(said("full date"));
  });

  it("does not speak of a record that was skipped", () => {
    expect(parseRis("TY  - BOOK\nET  - 2nd\nER  - \nTY  - BOOK\nTI  - Kept\nER  - \n", []).warnings).toEqual(["RIS record 1 was skipped because it had no title."]);
  });
});
