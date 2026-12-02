import { createElement } from "react";
import { defaultToolbarOrder } from "../../toolbar/registry";
import { CustomiseToolbar } from "../../toolbar/CustomiseToolbar";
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
  group: "Toolbar",
  order: 10,
  keywords: ["toolbar", "format", "reorder", "groups"],
  control: { kind: "custom", render: () => createElement(CustomiseToolbar) },
});

export const toolbarHidden = defineSetting<string[]>({
  id: "toolbar.hidden",
  reach: "app",
  default: [],
  parse: (raw) => stringList(raw)?.filter((id) => id !== "history" && id !== "right"),
  label: "Hidden toolbar groups",
  tab: "writing",
  group: "Toolbar",
  order: 20,
  control: { kind: "custom", render: () => null },
});

export const toolbarMode = defineSetting<"bar" | "selection">({
  id: "toolbar.mode",
  reach: "app",
  default: "bar",
  parse: (raw) => raw === "bar" || raw === "selection" ? raw : undefined,
  label: "Toolbar mode",
  tab: "writing",
  group: "Toolbar",
  order: 30,
  control: {
    kind: "choice",
    options: [
      { value: "bar", label: "Full toolbar" },
      { value: "selection", label: "Selection bar" },
    ],
  },
});
