import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import { documentExtensions } from "./extensions";
import { codeSwitch, collectCode } from "./pageUnitsCode";

const schema = getSchema(documentExtensions());
const code = schema.nodeFromJSON({ type: "codeBlock", content: [{ type: "text", text: "a\nb\nc" }] });
const dom = {} as HTMLElement;

function run(depth = 0) {
  const calls: { offset: number; depth: number }[] = [];
  const api = {
    leaf: (_n: unknown, offset: number, _d: unknown, d: number) => calls.push({ offset, depth: d }),
    descend: () => calls.push({ offset: -1, depth: -1 }),
  };
  return { handled: collectCode(code, 9, dom, depth, {} as any, api as any), calls };
}

describe("collectCode", () => {
  const saved = codeSwitch.split;
  beforeEach(() => {
    codeSwitch.split = true;
  });
  afterEach(() => {
    codeSwitch.split = saved;
  });

  it("leaves the block to the walker's default when the switch is off", () => {
    codeSwitch.split = false;
    expect(run()).toEqual({ handled: false, calls: [] });
  });

  it("makes the block one unit (never descends) when the switch is on", () => {
    expect(run()).toEqual({ handled: true, calls: [{ offset: 9, depth: 0 }] });
  });

  it("keeps the depth it was given (a block inside a list item or a quote)", () => {
    expect(run(2).calls).toEqual([{ offset: 9, depth: 2 }]);
  });
});
