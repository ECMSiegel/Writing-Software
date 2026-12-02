import { expect, it } from "vitest";
import { noteAreaLabel } from "./FootnoteArea";

it("labels the editor note area according to the placement setting", () => {
  expect(noteAreaLabel()).toBe("Footnotes");
  expect(noteAreaLabel("foot")).toBe("Footnotes");
  expect(noteAreaLabel("end")).toBe("Notes");
});
