import { describe, expect, it } from "vitest";
import { fragmentLabel, fragmentRest } from "./fragmentLabel";

describe("fragment label", () => {
  it("shows an ellipsis and the remaining words for an automatic title", () => {
    const entry = {
      kind: "fragment" as const,
      title: "A second review is planned for the",
      text: "A second review is planned for the following spring.",
    };
    expect(fragmentLabel(entry)).toBe("A second review is planned for the…");
    expect(fragmentRest(entry)).toBe("following spring.");
  });

  it("does not repeat the text when the whole collapsed text is the title", () => {
    const entry = {
      kind: "fragment" as const,
      title: "A second review is planned for the following spring.",
      text: " A second   review is planned for the\nfollowing spring. ",
    };
    expect(fragmentLabel(entry)).toBe("A second review is planned for the following spring.");
    expect(fragmentRest(entry)).toBe("");
  });

  it("keeps a renamed title and the whole text as its preview", () => {
    const entry = { kind: "fragment" as const, title: "Spring", text: "A second review is planned for spring." };
    expect(fragmentLabel(entry)).toBe("Spring");
    expect(fragmentRest(entry)).toBe("A second review is planned for spring.");
  });

  it("leaves section titles and text unchanged", () => {
    const entry = { kind: "section" as const, title: "Introduction", text: "A section paragraph." };
    expect(fragmentLabel(entry)).toBe("Introduction");
    expect(fragmentRest(entry)).toBe("A section paragraph.");
  });

  it("collapses line breaks in a fragment's preview", () => {
    const entry = {
      kind: "fragment" as const,
      title: "A second review is planned for the",
      text: "A second review is planned for the\nfollowing spring.",
    };
    expect(fragmentRest(entry)).toBe("following spring.");
  });
});
