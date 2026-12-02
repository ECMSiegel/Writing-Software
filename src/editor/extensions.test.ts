import { getSchema } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { documentExtensions } from "./extensions";

// MY19: the smart quotes and dashes switch leaves the Typography input rules out when off,
// and the document schema is the same either way (no stored text is changed by the switch).
describe("documentExtensions smart option", () => {
  const names = (opts?: { smart?: boolean }) => documentExtensions(opts).map((e) => e.name);

  it("includes Typography by default", () => {
    expect(names()).toContain("typography");
  });
  it("includes Typography when smart is true", () => {
    expect(names({ smart: true })).toContain("typography");
  });
  it("leaves Typography out when smart is false", () => {
    expect(names({ smart: false })).not.toContain("typography");
  });
  it("keeps the schema the same either way", () => {
    const on = getSchema(documentExtensions({ smart: true }));
    const off = getSchema(documentExtensions({ smart: false }));
    expect(Object.keys(off.nodes)).toEqual(Object.keys(on.nodes));
    expect(Object.keys(off.marks)).toEqual(Object.keys(on.marks));
  });
});
