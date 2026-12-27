import { useState, type ReactNode } from "react";
import { Dropdown } from "../components/Dropdown";
import { DateField } from "../components/controls/DateField";
import { DraftInput } from "../components/controls/NumberField";
import { formatDate } from "../dates";
import type { Project } from "../model";

// Every goal is this project's own: the same mark and Reset as the other rows.
const formatLocalDay = (iso: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return match ? formatDate(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : iso;
};
export const goalTrail = (atDefault: boolean, reset: () => void) => (
  <span className="row-trail cluster gap-3">
    <span className="settings-reach">This project</span>
    <button type="button" className="settings-text-action settings-reset" disabled={atDefault} onClick={reset}>Reset</button>
  </span>
);

/** The Goals tab's rows, for the open project only. */
export function GoalsBlock({
  project,
  goalScope,
  goalDay,
  baselineWords,
  onPatchGoal,
  onPatchGoalPreference,
}: {
  project: Project;
  goalScope: string;
  goalDay: string;
  baselineWords: number;
  onPatchGoal: (key: "totalWords" | "dailyWords" | "deadline", value: string) => string | void;
  onPatchGoalPreference: (key: "scope", value: string) => void;
}): ReactNode {
  const [refused, setRefused] = useState<{ key: string; text: string } | null>(null);
  const patch: typeof onPatchGoal = (key, value) => {
    const text = onPatchGoal(key, value);
    const show = () => setRefused(text ? { key, text } : null);
    // Left by a press: the line comes or goes after the click, or it would move the pressed control away.
    if (document.querySelector(":active")) window.addEventListener("click", show, { once: true, capture: true });
    else show();
  };
  const line = (key: string) => refused?.key === key && <p className="settings-status" role="status" data-error>{refused.text}</p>;
  return (
    <>
      <div className="settings-form stack gap-1">
        <div className="settings-field row gap-3"><span className="settings-label">Total word goal</span>
          <DraftInput type="number" min="1" step="1" aria-label="Total word goal" placeholder="Not set" value={String(project.goals?.totalWords ?? "")}
            save={(text) => patch("totalWords", text)} />
          <span className="settings-unit row">words</span>
          {goalTrail(project.goals?.totalWords === undefined, () => patch("totalWords", ""))}
        </div>
        {line("totalWords")}
        <div className="settings-field row gap-3"><span className="settings-label">Daily word goal</span>
          <DraftInput type="number" min="1" step="1" aria-label="Daily word goal" placeholder="Not set" value={String(project.goals?.dailyWords ?? "")}
            save={(text) => patch("dailyWords", text)} />
          <span className="settings-unit row">words</span>
          {goalTrail(project.goals?.dailyWords === undefined, () => patch("dailyWords", ""))}
        </div>
        {line("dailyWords")}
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
        <div className="settings-field row gap-3"><span className="settings-label">Deadline</span>
          <DateField label="Deadline" value={project.goals?.deadline ?? ""}
            set={(iso) => patch("deadline", iso)} />
          {goalTrail(!project.goals?.deadline, () => patch("deadline", ""))}
        </div>
        {line("deadline")}
      </div>
      <p className="settings-help">Current baseline: {baselineWords.toLocaleString()} {baselineWords === 1 ? "word" : "words"} on {formatLocalDay(goalDay)}.</p>
    </>
  );
}
