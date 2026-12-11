import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BibliographyPage } from "./BibliographyPage";
import { defaultPageLayout } from "../editor/formatting";
import { exportSettings } from "./documentSettingsDefaults";

const draw = (extra: Record<string, unknown> = {}) =>
  renderToStaticMarkup(
    createElement(BibliographyPage, {
      items: [],
      onChange: () => {},
      paged: false,
      onPagedChange: () => {},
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
});
