import { describe, it, expect, afterEach, vi } from "vitest";
import { emptyReport, isEmpty, mergeReports, pasteNotice, reportPaste, setPasteReporter, type PasteReport } from "./pasteReport";

const report = (lost: Partial<PasteReport> = {}): PasteReport => ({ ...emptyReport(), ...lost });

describe("the words of the paste note", () => {
  it("says nothing when nothing was lost", () => {
    expect(pasteNotice(report())).toBeNull();
    expect(pasteNotice(report(), false)).toBeNull();
  });

  it("names one thing in the singular and more in the plural", () => {
    expect(pasteNotice(report({ comments: 1 }))).toBe("Pasted. 1 comment couldn't come along.");
    expect(pasteNotice(report({ comments: 2 }))).toBe("Pasted. 2 comments couldn't come along.");
    expect(pasteNotice(report({ pictures: 1 }))).toBe("Pasted. 1 picture couldn't come along.");
    expect(pasteNotice(report({ footnotes: 1 }))).toBe("Pasted. 1 footnote couldn't come along.");
    expect(pasteNotice(report({ other: 1 }))).toBe("Pasted. 1 other thing couldn't come along.");
    expect(pasteNotice(report({ other: 2 }))).toBe("Pasted. 2 other things couldn't come along.");
  });

  it("joins two kinds with 'and', and three or more with commas and a last 'and'", () => {
    expect(pasteNotice(report({ comments: 2, pictures: 1 }))).toBe("Pasted. 2 comments and 1 picture couldn't come along.");
    expect(pasteNotice(report({ other: 3, footnotes: 2, comments: 1 }))).toBe(
      "Pasted. 1 comment, 2 footnotes and 3 other things couldn't come along.",
    );
    expect(pasteNotice(report({ comments: 1, pictures: 1, footnotes: 1, other: 1 }))).toBe(
      "Pasted. 1 comment, 1 picture, 1 footnote and 1 other thing couldn't come along.",
    );
  });

  it("does not say anything was pasted when nothing was", () => {
    expect(pasteNotice(report({ pictures: 1 }), false)).toBe("Nothing was pasted. 1 picture couldn't come along.");
  });

  it("has its own line for a refused paste, whatever else was counted", () => {
    const refused = "Nothing was pasted. This part of the table couldn't take it.";
    expect(pasteNotice(report({ refused: true }))).toBe(refused);
    expect(pasteNotice(report({ refused: true, comments: 2 }))).toBe(refused);
    expect(pasteNotice(report({ refused: true, split: true }))).toBe(refused);
  });

  it("says when merged cells were split to fit, before anything that couldn't come along", () => {
    expect(pasteNotice(report({ split: true }))).toBe("Pasted. Merged cells were split to fit.");
    expect(pasteNotice(report({ split: true, comments: 2 }))).toBe(
      "Pasted. Merged cells were split to fit. 2 comments couldn't come along.",
    );
  });
});

describe("adding reports up", () => {
  it("adds the counts and stays refused or split if either was", () => {
    expect(mergeReports(report({ comments: 1, pictures: 2 }), report({ comments: 1, footnotes: 3, other: 4 }))).toEqual(
      report({ comments: 2, pictures: 2, footnotes: 3, other: 4 }),
    );
    expect(mergeReports(report({ refused: true }), report()).refused).toBe(true);
    expect(mergeReports(report(), report({ refused: true })).refused).toBe(true);
    expect(mergeReports(report({ split: true }), report()).split).toBe(true);
    expect(mergeReports(report(), report({ split: true })).split).toBe(true);
  });

  it("is empty only when nothing was lost, split or refused", () => {
    expect(isEmpty(emptyReport())).toBe(true);
    for (const lost of [{ comments: 1 }, { pictures: 1 }, { footnotes: 1 }, { other: 1 }, { refused: true }, { split: true }]) {
      expect(isEmpty(report(lost))).toBe(false);
    }
  });
});

describe("telling whoever is listening", () => {
  afterEach(() => setPasteReporter(null));

  it("does nothing without a reporter", () => {
    expect(() => reportPaste(report({ refused: true }))).not.toThrow();
  });

  it("hands the report to the reporter until it is taken away", () => {
    const heard = vi.fn();
    setPasteReporter(heard);
    reportPaste(report({ pictures: 1 }));
    setPasteReporter(null);
    reportPaste(report({ pictures: 1 }));
    expect(heard.mock.calls).toEqual([[report({ pictures: 1 })]]);
  });

  it("never throws, even when the reporter does", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    setPasteReporter(() => {
      throw new Error("no notice slot");
    });
    expect(() => reportPaste(report({ refused: true }))).not.toThrow();
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
  });
});
