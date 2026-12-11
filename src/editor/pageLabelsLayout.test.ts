import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PageLabels } from "./PageLabels";
import { defaultPageLayout, paperGeometry } from "./formatting";
import { exportSettings } from "../research/documentSettingsDefaults";
import { projectLayout } from "../layoutTraits";

const settings = { ...exportSettings(undefined), pageNumbers: true };
const draw = (extra: Record<string, unknown>) =>
  renderToStaticMarkup(
    createElement(PageLabels, { pages: 2, geometry: paperGeometry(defaultPageLayout), settings, templateId: "chicago", ...extra }),
  );
const labels = (html: string) => [...html.matchAll(/data-page="(\d)"[^>]*>([^<]*)</g)].map((m) => `${m[1]}:${m[2]}`);

describe("PageLabels layout", () => {
  it("with no layout prop the output is today's: Chicago leaves the title page unnumbered", () => {
    expect(labels(draw({}))).toEqual(["1:1"]);
  });
  it("an APA layout shows 1 on the first page", () => {
    const layout = projectLayout({ templateId: "chicago", research: { citationStyle: "apa" } });
    expect(labels(draw({ layout }))).toEqual(["0:1", "1:2"]);
  });
});
