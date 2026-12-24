import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import type { Project } from "../model";
import type { Panel } from "./panelRequest";

/** Keeps the open project's tab title and remembered place (section, destination) current. */
export function useTabSync(input: {
  project: Project | null;
  active: string;
  destination: string;
  /** The panel asked for, shown again with its project. */
  request: Panel | null;
  locations: MutableRefObject<
    Record<string, { active: string; destination: string; panel: Panel | null }>
  >;
  setTabs: Dispatch<SetStateAction<{ id: string; title: string }[]>>;
}) {
  const { project, active, destination, request, locations, setTabs } = input;
  useEffect(() => {
    if (project) {
      locations.current[project.id] = { active, destination, panel: request };
      setTabs((tabs) =>
        tabs.some((t) => t.id === project.id)
          ? tabs.map((t) =>
              t.id === project.id && t.title !== project.title
                ? { ...t, title: project.title }
                : t,
            )
          : [...tabs, { id: project.id, title: project.title }],
      );
    }
  }, [project?.id, project?.title, active, destination, request]);
}
