import type { Project } from "../../model";
import { defineSetting } from "../store";

type Goals = NonNullable<Project["goals"]>;
export const goals = defineSetting<Goals>({
  id: "goals.main",
  reach: "project",
  default: {},
  parse: (raw) => (raw && typeof raw === "object" ? (raw as Goals) : undefined),
  label: "Writing goals",
  tab: "goals",
  group: "Goals",
  keywords: ["word goal", "daily", "deadline"],
  control: { kind: "custom", render: () => null },
  project: { get: (p) => p.goals, set: (p, value) => ({ ...p, goals: value }) },
});
