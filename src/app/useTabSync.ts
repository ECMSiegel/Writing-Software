import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import type { Project } from "../model";

/** Keeps the open project's tab title and remembered place (section, mode, destination) current. */
export function useTabSync(input: {
  project: Project | null;
  active: string;
  mode: "write" | "read";
  destination: string;
  locations: MutableRefObject<
    Record<string, { active: string; mode: "write" | "read"; destination: string }>
  >;
  setTabs: Dispatch<SetStateAction<{ id: string; title: string }[]>>;
}) {
  const { project, active, mode, destination, locations, setTabs } = input;
  useEffect(() => {
    if (project) {
      locations.current[project.id] = { active, mode, destination };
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
  }, [project?.id, project?.title, active, mode, destination]);
}
