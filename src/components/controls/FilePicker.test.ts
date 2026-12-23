import { describe, expect, it } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FilePicker } from "./FilePicker";

const picker = (directory?: boolean) =>
  renderToStaticMarkup(h(FilePicker, { label: "Choose", directory, onFiles: () => {}, children: () => null }));

describe("FilePicker", () => {
  it("picks a folder only when asked to", () => {
    expect(picker(true)).toContain('webkitdirectory=""');
    expect(picker()).not.toContain("webkitdirectory");
    expect(picker(false)).not.toContain("webkitdirectory");
  });
});
