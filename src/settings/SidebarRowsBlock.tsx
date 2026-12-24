import type { ReactNode } from "react";
import { CheckboxListRow } from "../components/CheckboxListRow";
import type { Project } from "../model";
import { rowShown, sidebarRows, withRowHidden, withRowShown } from "../organization/sidebarRows";
import type { ProjectMutate } from "./store";

/** The open project's ticks in Appearance > Sidebar, one per row that can be switched off. They are bare rows:
 *  the Sidebar group draws them in its own tick list. */
export function SidebarRowsBlock({
  project,
  mutate,
  onRowHidden,
}: {
  project: Project | null;
  mutate: (...args: Parameters<ProjectMutate>) => void;
  /** A sidebar row was just hidden: leave it if it is on screen. */
  onRowHidden: (id: string) => void;
}): ReactNode {
  if (!project) return null;
  return sidebarRows.filter((row) => row.hideable).map(({ id, label: name }) => {
    const label = "Show " + name;
    const shown = rowShown(project, id);
    const setShown = (on: boolean) => {
      mutate((p) => (on ? withRowShown : withRowHidden)(p, id), undefined, { label: "Show or hide a row", undo: true });
      if (!on) onRowHidden(id);
    };
    return (
      <div className="settings-row" key={id}>
        <CheckboxListRow
          grip="none"
          label={label}
          checked={shown}
          onChange={setShown}
          end={
            <span className="cluster gap-3">
              <span className="settings-reach">This project</span>
              <button type="button" className="settings-text-action settings-reset" disabled={shown} onClick={() => setShown(true)}>
                Reset
              </button>
            </span>
          }
        />
      </div>
    );
  });
}
