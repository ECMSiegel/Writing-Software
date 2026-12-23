import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AlignLeft, Check, Link } from "lucide-react";
import { describe, expect, it } from "vitest";
import type { ToolbarContext, ToolbarMenuRow } from "./core";
import { ToolbarMenu, ToolbarMenuRows } from "./ToolbarMenu";

const row = (patch: Partial<ToolbarMenuRow> & { id: string }): ToolbarMenuRow => ({ label: patch.id, run: () => {}, ...patch });

/** The markup of each row. */
const draw = (rows: ToolbarMenuRow[], iconColumn?: boolean): string[] =>
  renderToStaticMarkup(createElement(ToolbarMenuRows, { rows, iconColumn })).match(/<button[\s\S]*?<\/button>/g) ?? [];

const tick = renderToStaticMarkup(createElement(Check, { size: 16 }));
const alignIcon = renderToStaticMarkup(createElement(AlignLeft, { size: 16, "aria-hidden": "true" }));

describe("toolbar menu rows", () => {
  it("are menu items, and radio items on every row once any row is a choice", () => {
    const plain = draw([row({ id: "Link" }), row({ id: "Table" })]);
    for (const html of plain) {
      expect(html).toContain('role="menuitem"');
      expect(html).not.toContain("aria-checked");
      expect(html).not.toContain("dropdown-check");
    }
    const [on, off] = draw([row({ id: "Bullet list", checked: true }), row({ id: "Numbered list" })]);
    expect(on).toContain('role="menuitemradio" aria-checked="true"');
    expect(off).toContain('role="menuitemradio" aria-checked="false"');
    expect(on).toContain("is-current");
    expect(off).not.toContain("is-current");
    // Every row keeps the tick column; only the chosen one draws a tick in it.
    expect(on).toContain(`<span class="dropdown-check" aria-hidden="true">${tick}</span>`);
    expect(off).toContain('<span class="dropdown-check" aria-hidden="true"></span>');
  });

  it("say when they are disabled", () => {
    const [off, on] = draw([row({ id: "Table", disabled: true }), row({ id: "Link" })]);
    expect(off).toContain('aria-disabled="true"');
    expect(on).not.toContain("aria-disabled");
  });

  it("take ariaLabel as their accessible name when given one", () => {
    const [named, plain] = draw([row({ id: "Link", ariaLabel: "Add or edit link" }), row({ id: "Table" })]);
    expect(named).toContain('aria-label="Add or edit link"');
    expect(plain).not.toContain("aria-label");
  });

  it("without the icon column are drawn as the Align rows were: tick, icon, label", () => {
    const [checked] = draw([row({ id: "Align left", icon: AlignLeft, checked: true })]);
    expect(checked).toBe(
      '<button type="button" role="menuitemradio" aria-checked="true" data-popover-item="" class="dropdown-option row gap-3 is-current">' +
        `<span class="dropdown-check" aria-hidden="true">${tick}</span>${alignIcon}<span class="row-label">Align left</span></button>`,
    );
    const [bare] = draw([row({ id: "Block quote", checked: false })]);
    expect(bare).not.toContain("context-menu-icon");
    expect(bare).not.toContain("<svg");
  });

  it("with the icon column keep the icon box on every row, then label, then tick", () => {
    const [iconned, bare] = draw([row({ id: "Link", icon: Link, checked: true }), row({ id: "Table" })], true);
    const box = '<span class="context-menu-icon" aria-hidden="true">';
    for (const html of [iconned, bare]) {
      expect(html).toContain(box);
      expect(html.indexOf(box)).toBeLessThan(html.indexOf("row-label"));
      expect(html.indexOf("row-label")).toBeLessThan(html.indexOf("dropdown-check"));
    }
    expect(iconned).toContain(`${box}<svg`);
    expect(bare).toContain(`${box}</span>`);
  });
});

describe("toolbar menu button", () => {
  it("is drawn as the Align button was", () => {
    const t = { ic: "slot-toolbar", mp: {}, inMore: false } as unknown as ToolbarContext;
    const html = renderToStaticMarkup(createElement(ToolbarMenu, { t, label: "Align", icon: AlignLeft, role: "menu", rows: [] }));
    expect(html).toBe(
      '<span class="toolbar-anchor" data-toolbar-panel=""><button type="button" class="slot-toolbar" aria-label="Align" title="Align" aria-haspopup="menu" aria-expanded="false">' +
        `${alignIcon}<span class="toolbar-label" aria-hidden="true">Align</span></button></span>`,
    );
  });
});
