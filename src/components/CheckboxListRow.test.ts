import { describe, expect, it } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GripVertical } from "lucide-react";
import { CheckboxListRow } from "./CheckboxListRow";

const GRIP = renderToStaticMarkup(h(GripVertical, { size: 16, "aria-hidden": "true" }));
const HIDDEN = renderToStaticMarkup(h(GripVertical, { size: 16, "aria-hidden": "true", style: { visibility: "hidden" } }));
const BOX = '<input type="checkbox" checked=""/>';
const nothing = () => {};
const drag = {
  onPointerDown: nothing,
  onPointerMove: nothing,
  onPointerUp: nothing,
  onPointerCancel: nothing,
  style: undefined,
  "data-drag-index": 2,
};
const row = (props: Partial<Parameters<typeof CheckboxListRow>[0]>) =>
  renderToStaticMarkup(h(CheckboxListRow, { label: "L", checked: true, onChange: nothing, grip: "show", ...props }));

describe("CheckboxListRow", () => {
  it("draws show and reserve as before, for the lists that have not moved yet", () => {
    expect(row({ grip: "show" })).toBe(`<div role="listitem" class="checkbox-list-row cluster gap-2">${GRIP}<label class="cluster gap-2">${BOX}L</label></div>`);
    expect(row({ grip: "reserve" })).toBe(`<div role="listitem" class="checkbox-list-row cluster gap-2">${HIDDEN}<label class="cluster gap-2">${BOX}L</label></div>`);
    expect(row({ grip: "show", drag })).toBe(
      `<div role="listitem" data-drag-index="2" class="checkbox-list-row cluster gap-2 is-draggable">${GRIP}<label class="cluster gap-2">${BOX}L</label></div>`,
    );
  });

  const label = `<label class="tick-label cluster gap-2">${BOX}L</label>`;

  it("draws the three tick rows: a grip, an invisible grip, or none", () => {
    expect(row({ grip: "drag", drag })).toBe(`<div role="listitem" data-drag-index="2" class="checkbox-list-row tick-row is-draggable">${GRIP}${label}</div>`);
    expect(row({ grip: "drag" })).toBe(`<div role="listitem" class="checkbox-list-row tick-row is-draggable">${GRIP}${label}</div>`);
    expect(row({ grip: "hidden" })).toBe(`<div role="listitem" class="checkbox-list-row tick-row">${HIDDEN}${label}</div>`);
    expect(row({ grip: "none" })).toBe(`<div role="listitem" class="checkbox-list-row tick-row">${label}</div>`);
  });

  it("puts `end` in the trail at the row's far edge", () => {
    expect(row({ grip: "none", end: h("button", null, "Reset") })).toBe(
      `<div role="listitem" class="checkbox-list-row tick-row">${label}<span class="row-trail"><button>Reset</button></span></div>`,
    );
  });
});
