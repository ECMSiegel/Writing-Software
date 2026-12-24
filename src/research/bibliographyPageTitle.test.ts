import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BibliographyPage } from "./BibliographyPage";
import { defaultPageLayout } from "../editor/formatting";
import { exportSettings } from "./documentSettingsDefaults";

const TYPE = {
  "--document-font": "Arial, sans-serif",
  "--document-size": "13pt",
  "--heading-1-size": "17pt",
};

const draw = (extra: Record<string, unknown> = {}) =>
  renderToStaticMarkup(
    createElement(BibliographyPage, {
      items: [],
      onChange: () => {},
      type: TYPE,
      layout: defaultPageLayout,
      pageSettings: exportSettings(undefined),
      templateId: undefined,
      revision: "r1",
      ...extra,
    }),
  );

describe("BibliographyPage title", () => {
  it("no prop gives today's strings", () => {
    const out = draw();
    expect(out).toContain("<h1>Bibliography</h1>");
    expect(out).toContain('aria-label="Bibliography"');
    expect(out).toContain("Bibliography order");
  });
  it('title="References" changes the heading, the aria-label and the order control label', () => {
    const out = draw({ title: "References" });
    expect(out).toContain("<h1>References</h1>");
    expect(out).toContain('aria-label="References"');
    expect(out).toContain("References order");
    expect(out).not.toContain("Bibliography");
  });
  it("always renders as pages with the given document type and no Page view toggle", () => {
    const out = draw();
    expect(out).toContain("is-page-view");
    expect(out).not.toContain("Page view");
    expect(out).toContain("--document-size:13pt");
    expect(out).toContain("--heading-1-size:17pt");
  });
});
