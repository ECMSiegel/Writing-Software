import { createElement } from "react";
import { defaultToolbarOrder } from "../../toolbar/registry";
import { CustomiseToolbar } from "../../toolbar/CustomiseToolbar";
import { ListPopover } from "../ListPopover";
import { defineSetting } from "../store";

const stringList = (raw: unknown): string[] | undefined =>
  Array.isArray(raw) && raw.every((value) => typeof value === "string")
    ? [...new Set(raw)]
    : undefined;

export const toolbarOrder = defineSetting<string[]>({
  id: "toolbar.order",
  reach: "app",
  default: defaultToolbarOrder(),
  parse: stringList,
  label: "Customise toolbar",
  tab: "writing",
  group: "Toolbar and strip",
  order: 10,
  keywords: ["toolbar", "format", "reorder", "groups"],
  control: { kind: "custom", render: () => createElement(ListPopover, { label: "Customise toolbar", children: createElement(CustomiseToolbar) }) },
});

export const toolbarHidden = defineSetting<string[]>({
  id: "toolbar.hidden",
  reach: "app",
  // Indent and Headings start off (owner, 2026-12-30).
  default: ["indent", "outline"],
  parse: (raw) => stringList(raw)?.filter((id) => id !== "history"),
  label: "Hidden toolbar groups",
  tab: "writing",
  group: "Toolbar",
  order: 20,
  control: { kind: "custom", render: () => null },
});
