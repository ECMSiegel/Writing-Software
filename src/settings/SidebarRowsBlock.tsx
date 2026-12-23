import type { ReactNode } from "react";
import type { Project } from "../model";
import { sidebarRows as declaredRows } from "../organization/sidebarRows";
import { sidebarHidden } from "./defs/sidebar";

/** The Bottom rows block of Appearance, for the open project only: a tick per hideable row. */
export function SidebarRowsBlock({
  project,
  mutate,
  onRowHidden,
}: {
  project: Project | null;
  mutate: (change: (p: Project) => Project) => void;
  /** A bottom sidebar row was just hidden: leave it if it is on screen. */
  onRowHidden: (id: string) => void;
}): ReactNode {
  if (!project) return null;
  const hideableRows = declaredRows.filter((row) => row.place === "bottom" && row.hideable);
  return (
    <section className="settings-section stack gap-4">
      <h2>Bottom rows</h2>
      <div className="settings-form stack gap-3">
        {hideableRows.map(({ id, label: name }) => {
          const label = "Show " + name;
          const shown = !(project.sidebarHidden ?? []).includes(id);
          const setShown = (on: boolean) => {
            const hidden = new Set(project.sidebarHidden ?? []);
            if (on) hidden.delete(id);
            else hidden.add(id);
            mutate((p) => sidebarHidden.project!.set(p, [...hidden]));
            if (!on) onRowHidden(id);
          };
          return (
            <div className="settings-row row gap-3" key={id}>
              <span className="settings-label" aria-hidden="true" />
              <label className="settings-check cluster gap-2">
                <input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} />
                {label}
              </label>
              <span className="row-trail cluster gap-3">
                <span className="settings-reach">This project</span>
                <button type="button" className="settings-text-action settings-reset" disabled={shown} onClick={() => setShown(true)}>
                  Reset
                </button>
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
