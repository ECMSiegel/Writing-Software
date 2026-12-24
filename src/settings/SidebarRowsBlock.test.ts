import { describe, expect, it } from "vitest";
import { isValidElement, type ReactNode } from "react";
import { CheckboxListRow } from "../components/CheckboxListRow";
import { newProject, type Project } from "../model";
import { sidebarRows } from "../organization/sidebarRows";
import { SidebarRowsBlock } from "./SidebarRowsBlock";

type Tick = { label: string; onChange: (on: boolean) => void };
const ticksIn = (node: ReactNode): Tick[] => {
  if (Array.isArray(node)) return node.flatMap(ticksIn);
  if (!isValidElement<{ children?: ReactNode }>(node)) return [];
  return node.type === CheckboxListRow ? [node.props as unknown as Tick] : ticksIn(node.props.children);
};

/** The block draws with no hooks, so it can be called and its ticks pressed. */
function block(sidebarHidden: string[]) {
  let project: Project = { ...newProject("Rows"), sidebarHidden };
  const left: string[] = [];
  const ticks = () => ticksIn(SidebarRowsBlock({ project, mutate: (change) => { project = change(project); }, onRowHidden: (id) => left.push(id) }));
  const press = (label: string, on: boolean) => ticks().find((tick) => tick.label === label)!.onChange(on);
  return { ticks, press, left, hidden: () => project.sidebarHidden };
}

describe("the sidebar ticks in Settings", () => {
  it("has one per row that can be switched off, in the sidebar's order", () => {
    expect(block([]).ticks().map((tick) => tick.label)).toEqual(sidebarRows.filter((row) => row.hideable).map((row) => "Show " + row.label));
  });
  it("toggling Comments keeps the names it draws no tick for, and read", () => {
    const { press, hidden } = block(["fragments", "zzz", "read"]);
    press("Show Comments", false);
    expect(hidden()).toEqual(["fragments", "zzz", "read", "comments"]);
    press("Show Comments", true);
    expect(hidden()).toEqual(["fragments", "zzz", "read"]);
  });
  it("says which row was just hidden, so the app can leave it, and nothing when it is shown", () => {
    const { press, left } = block([]);
    press("Show Comments", false);
    press("Show Comments", true);
    expect(left).toEqual(["comments"]);
  });
});
