import { describe, expect, it } from "vitest";
import { paneNames } from "./panes";

describe("paneNames", () => {
  it("names two panes left and right", () => expect(paneNames(2)).toEqual(["left", "right"]));
  it("names three panes left, middle and right", () => expect(paneNames(3)).toEqual(["left", "middle", "right"]));
  it("names one pane left and right", () => expect(paneNames(1)).toEqual(["left", "right"]));
});
