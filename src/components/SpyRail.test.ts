import { describe, expect, it } from "vitest";
import { railFull } from "./SpyRail";

describe("railFull", () => {
  // A dash's hit area is one pitch tall, so the two end dashes need their whole pitch too.
  it("is full as soon as the dashes do not all fit at one pitch each", () => {
    expect(railFull(50, 589, 12)).toBe(true);
    expect(railFull(50, 590, 12)).toBe(true);
    expect(railFull(50, 599, 12)).toBe(true);
    expect(railFull(50, 600, 12)).toBe(false);
    expect(railFull(400, 600, 12)).toBe(true);
  });
});
