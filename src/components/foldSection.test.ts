import { createElement, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FoldSection, readFoldMap, useFoldMap, writeFoldMap } from "./FoldSection";
import { scrollFadeObserveOptions } from "./scrollFade";

const draw = (props: { open: boolean; headingLevel?: 2 | 3 }) =>
  renderToStaticMarkup(
    createElement(
      FoldSection,
      { id: "paper", title: "Paper", onOpenChange: () => {}, ...props, children: createElement("p", null, "Rows") },
    ),
  );

const bodyTag = (html: string) => /<div id="paper-body"[^>]*>/.exec(html)![0];

describe("the fold memory", () => {
  it("reads a missing key as nothing folded", () => {
    expect(readFoldMap({ getItem: () => null }, "k")).toEqual({});
  });

  it("keeps only the true and false values", () => {
    const getItem = vi.fn(() => '{"a":true,"b":"x"}');
    expect(readFoldMap({ getItem }, "k")).toStrictEqual({ a: true });
    expect(getItem).toHaveBeenCalledWith("k");
  });

  it("reads garbage as nothing folded", () => {
    for (const raw of ["{nope", "null", "[true]", '"a"']) {
      expect(readFoldMap({ getItem: () => raw }, "k")).toStrictEqual({});
    }
  });

  it("never throws when storage does", () => {
    const blocked = () => { throw new Error("blocked"); };
    expect(readFoldMap({ getItem: blocked }, "k")).toEqual({});
    expect(() => writeFoldMap({ setItem: blocked }, "k", { a: true })).not.toThrow();
  });

  it("writes a JSON object of booleans under its key", () => {
    const setItem = vi.fn();
    writeFoldMap({ setItem }, "k", { a: true, b: false });
    expect(setItem).toHaveBeenCalledWith("k", '{"a":true,"b":false}');
  });
});

describe("useFoldMap", () => {
  // No DOM library here: the server renderer re-runs a component that sets its own state, one step a pass.
  function run(stored: string | null, steps: ((folds: ReturnType<typeof useFoldMap>) => void)[]) {
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { getItem: () => stored, setItem });
    const seen: Record<string, boolean>[] = [];
    function Probe() {
      const folds = useFoldMap("k", { a: true, b: true });
      const [step, setStep] = useState(0);
      seen[step] = folds.folded;
      if (step < steps.length) {
        steps[step](folds);
        setStep(step + 1);
      }
      return null;
    }
    renderToStaticMarkup(createElement(Probe));
    vi.unstubAllGlobals();
    return { seen, written: setItem.mock.calls.map(([, value]) => JSON.parse(value as string)) };
  }

  it("starts from the stored folds over the defaults, and writes nothing", () => {
    const { seen, written } = run('{"a":false}', []);
    expect(seen).toEqual([{ a: false, b: true }]);
    expect(written).toEqual([]);
  });

  it("writes each change back, and nothing when unfolding what is open", () => {
    const { seen, written } = run(null, [(f) => f.unfold("a"), (f) => f.unfold("a"), (f) => f.toggle("c")]);
    expect(seen.at(-1)).toEqual({ a: false, b: true, c: true });
    expect(written).toEqual([{ a: false, b: true }, { a: false, b: true, c: true }]);
  });

  it("works where there is no storage", () => {
    function Probe() {
      return createElement("p", null, JSON.stringify(useFoldMap("k", { a: true }).folded));
    }
    vi.stubGlobal("localStorage", undefined);
    expect(renderToStaticMarkup(createElement(Probe))).toContain("true");
    vi.unstubAllGlobals();
  });
});

describe("FoldSection", () => {
  it("folded: not expanded, the body hidden, the chevron turned", () => {
    const html = draw({ open: false });
    expect(html).toContain('aria-expanded="false"');
    expect(bodyTag(html)).toContain(' hidden=""');
    expect(html).toContain('data-collapsed="true"');
  });

  it("open: expanded, nothing hidden, the chevron straight", () => {
    const html = draw({ open: true });
    expect(html).toContain('aria-expanded="true"');
    expect(bodyTag(html)).not.toContain(' hidden=""');
    expect(html).not.toContain("data-collapsed");
    expect(html).toContain("<p>Rows</p>");
  });

  it("keeps the folded body's content in the page", () => {
    expect(draw({ open: false })).toContain("<p>Rows</p>");
  });

  it("is a level 3 heading unless told to be level 2", () => {
    expect(draw({ open: true })).toContain("<h3>");
    expect(draw({ open: true, headingLevel: 2 })).toContain("<h2>");
  });

  it("is one button holding the name and then the chevron", () => {
    const html = draw({ open: true });
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toMatch(
      /^<div class="fold-section stack" data-fold="paper"><h3><button type="button" class="fold-row" id="paper-heading" aria-expanded="true" aria-controls="paper-body"><span class="fold-title">Paper<\/span><svg [^>]*class="[^"]*\bgroup-chevron\b[^"]*"[^>]*>.*?<\/svg><\/button><\/h3>/,
    );
    expect(html).toContain('<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14"');
  });

  it("has a body that is a named region with no class", () => {
    const tag = bodyTag(draw({ open: true }));
    expect(tag).toContain('role="region"');
    expect(tag).toContain('aria-labelledby="paper-heading"');
    expect(tag).not.toContain("class=");
  });

  it("types no style of its own", () => {
    expect(draw({ open: false }) + draw({ open: true })).not.toContain("style=");
  });
});

describe("scrollFadeObserveOptions", () => {
  it("is today's options when hidden is not watched", () => {
    expect(scrollFadeObserveOptions(false)).toStrictEqual({ childList: true, subtree: true, characterData: true });
  });

  it("adds the hidden attribute when asked", () => {
    expect(scrollFadeObserveOptions(true)).toStrictEqual({
      childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["hidden"],
    });
    expect(scrollFadeObserveOptions(true).attributeFilter).toEqual(["hidden"]);
  });
});
