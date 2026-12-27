import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Bold, Check, Italic, Scissors } from "lucide-react";
import { describe, expect, it } from "vitest";
import { ContextMenuIcons, ContextMenuRow, type ContextMenuItem } from "./ContextMenu";
import { stripMove } from "./stripMove";

type Plain = Extract<ContextMenuItem, { kind?: undefined }>;
const item = (patch: Partial<Plain> & { label: string }): Plain => ({ run: () => {}, ...patch });

const draw = (patch: Partial<Plain> & { label: string }, props: { checkColumn?: boolean; iconColumn?: boolean } = {}) =>
  renderToStaticMarkup(createElement(ContextMenuRow, { item: item(patch), ...props }));

const tick = renderToStaticMarkup(createElement(Check, { size: 16 }));
const cut = renderToStaticMarkup(createElement(Scissors, { size: 16, "aria-hidden": "true" }));
const box = '<span class="context-menu-icon" aria-hidden="true">';

describe("right-click menu rows", () => {
  it("are drawn as before when nothing new is asked for", () => {
    expect(draw({ label: "Open" })).toBe(
      '<div role="menuitem" class="dropdown-option context-menu-item row"><span class="row-label">Open</span></div>',
    );
    expect(draw({ label: "Name", checked: true }, { checkColumn: true })).toBe(
      '<div role="menuitemcheckbox" aria-checked="true" class="dropdown-option context-menu-item row">' +
        `<span class="dropdown-check" aria-hidden="true">${tick}</span><span class="row-label">Name</span></div>`,
    );
  });

  it("say when they are disabled", () => {
    expect(draw({ label: "Move up", disabled: true })).toContain('aria-disabled="true"');
    expect(draw({ label: "Move down" })).not.toContain("aria-disabled");
  });

  it("without the icon column put the tick first, and only a row with an icon draws one", () => {
    const html = draw({ label: "Cut", icon: Scissors, hint: "⌘X" }, { checkColumn: true });
    expect(html).toContain(
      `<span class="dropdown-check" aria-hidden="true"></span>${cut}<span class="row-label">Cut</span>` +
        '<span class="popover-shortcut row-trail" aria-hidden="true">⌘X</span></div>',
    );
    expect(draw({ label: "Open" }, { checkColumn: true })).not.toContain("context-menu-icon");
    expect(html).not.toContain("context-menu-icon");
  });

  it("with the icon column keep the icon box on every row: icon, label, key, tick", () => {
    const columns = { checkColumn: true, iconColumn: true };
    const iconned = draw({ label: "Cut", icon: Scissors, hint: "⌘X", checked: true }, columns);
    const bare = draw({ label: "Comment" }, columns);
    expect(iconned).toContain(`${box}<svg`);
    expect(bare).toContain(`${box}</span><span class="row-label">Comment</span>`);
    expect(bare).toContain('<span class="dropdown-check" aria-hidden="true"></span></div>');
    const order = [box, "row-label", "popover-shortcut row-trail", "dropdown-check"].map((part) => iconned.indexOf(part));
    expect(order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1]))).toBe(true);
  });
});

describe("right-click menu icons row", () => {
  const icons: Extract<ContextMenuItem, { kind: "icons" }> = {
    kind: "icons",
    label: "Format",
    options: [
      { id: "bold", label: "Bold", icon: Bold, active: true },
      { id: "italic", label: "Italic", icon: Italic, active: false },
    ],
    onPick: () => {},
  };
  const html = renderToStaticMarkup(createElement(ContextMenuIcons, { item: icons }));
  const buttons = html.match(/<button[^>]*>/g) ?? [];

  it("is one named group of named toggle buttons, one per option", () => {
    expect(html).toContain('role="group" aria-label="Format"');
    expect(buttons).toHaveLength(2);
    for (const button of buttons) expect(button).toContain('class="icon-button slot icon-grow"');
    expect(buttons[0]).toContain('aria-label="Bold"');
    expect(buttons[0]).toContain('aria-pressed="true"');
    expect(buttons[1]).toContain('aria-label="Italic"');
    expect(buttons[1]).toContain('aria-pressed="false"');
  });

  it("has one button in the Tab order", () => {
    expect(buttons.map((button) => /tabindex="(-?\d)"/i.exec(button)?.[1])).toEqual(["0", "-1"]);
  });

  it("moves with Left and Right, wrapping, and Home and End go to the ends", () => {
    expect(stripMove("ArrowRight", 0, 4)).toBe(1);
    expect(stripMove("ArrowRight", 3, 4)).toBe(0);
    expect(stripMove("ArrowLeft", 0, 4)).toBe(3);
    expect(stripMove("Home", 2, 4)).toBe(0);
    expect(stripMove("End", 0, 4)).toBe(3);
    expect(stripMove("ArrowDown", 0, 4)).toBeNull();
    expect(stripMove("ArrowRight", 0, 0)).toBeNull();
  });
});
