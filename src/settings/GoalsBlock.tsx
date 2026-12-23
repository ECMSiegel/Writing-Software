import type { ReactNode } from "react";
import { Dropdown } from "../components/Dropdown";
import { DateField } from "../components/controls/DateField";
import { formatDate } from "../dates";
import type { Project } from "../model";

// Every goal is this project's own: the same mark and Reset as the other rows.
const formatLocalDay = (iso: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return match ? formatDate(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : iso;
};
const goalTrail = (atDefault: boolean, reset: () => void) => (
  <span className="row-trail cluster gap-3">
    <span className="settings-reach">This project</span>
    <button type="button" className="settings-text-action settings-reset" disabled={atDefault} onClick={reset}>Reset</button>
  </span>
);

/** The Goals tab's rows, for the open project only. */
export function GoalsBlock({
  project,
  goalScope,
  goalMode,
  goalDay,
  baselineWords,
  onPatchGoal,
  onPatchGoalPreference,
}: {
  project: Project | null;
  goalScope: string;
  goalMode: string;
  goalDay: string;
  baselineWords: number;
  onPatchGoal: (key: "totalWords" | "dailyWords" | "deadline", value: string) => void;
  onPatchGoalPreference: (key: "scope" | "dayMode", value: string) => void;
}): ReactNode {
  if (!project) return null;
  return (
    <section className="settings-section stack gap-4">
      <h2>Goals</h2>
      <div className="settings-form stack gap-3">
        <div className="settings-field row gap-3"><span className="settings-label">Total word goal</span>
          <input type="number" min="1" step="1" aria-label="Total word goal" placeholder="Not set" value={project.goals?.totalWords ?? ""}
            onChange={(event) => onPatchGoal("totalWords", event.target.value)} />
          <span className="settings-unit row">words</span>
          {goalTrail(project.goals?.totalWords === undefined, () => onPatchGoal("totalWords", ""))}
        </div>
        <div className="settings-field row gap-3"><span className="settings-label">Daily word goal</span>
          <input type="number" min="1" step="1" aria-label="Daily word goal" placeholder="Not set" value={project.goals?.dailyWords ?? ""}
            onChange={(event) => onPatchGoal("dailyWords", event.target.value)} />
          <span className="settings-unit row">words</span>
          {goalTrail(project.goals?.dailyWords === undefined, () => onPatchGoal("dailyWords", ""))}
        </div>
        <div className="settings-field row gap-3">
          <span className="settings-label">Goal scope</span>
          <Dropdown
            label="Goal scope"
            value={goalScope}
            options={[
              { value: "manuscript", label: "Manuscript" },
              { value: "manuscript-and-fragments", label: "Manuscript and fragments" },
            ]}
            onChange={(value) => onPatchGoalPreference("scope", value)}
          />
          {goalTrail(goalScope === "manuscript", () => onPatchGoalPreference("scope", "manuscript"))}
        </div>
        <div className="settings-field row gap-3">
          <span className="settings-label">Goal day</span>
          <Dropdown
            label="Goal day"
            value={goalMode}
            options={[
              { value: "local", label: "Local day" },
              { value: "utc", label: "UTC day" },
            ]}
            onChange={(value) => onPatchGoalPreference("dayMode", value)}
          />
          {goalTrail(goalMode === "local", () => onPatchGoalPreference("dayMode", "local"))}
        </div>
        <div className="settings-field row gap-3"><span className="settings-label">Deadline</span>
          <DateField label="Deadline" value={project.goals?.deadline ?? ""}
            set={(iso) => onPatchGoal("deadline", iso)} />
          {goalTrail(!project.goals?.deadline, () => onPatchGoal("deadline", ""))}
        </div>
      </div>
      <p className="settings-help">Current baseline: {baselineWords.toLocaleString()} words on {formatLocalDay(goalDay)}.</p>
    </section>
  );
}
