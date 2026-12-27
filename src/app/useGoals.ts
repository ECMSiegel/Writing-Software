import { useEffect, useMemo, useRef, useState } from "react";
import { isValidGoalDeadline, type Project } from "../model";
import type { ProjectSummary } from "../derived/projectIndex";
import { chooseBaseline, goalBaselineKey, goalDate, goalStatus, goalWords } from "../goals";
import { readGoalBaseline, writeGoalBaseline } from "./sessionState";
import type { Mutate } from "./useProjectMutation";

/** Writing goals: the day the goals count from, today's starting word count, the progress shown in the footer, and the two ways to change a goal. */
export function useGoals(input: {
  project: Project | null;
  projectSummary: ProjectSummary | null;
  mutate: Mutate;
  setNotice: (text: string) => void;
}) {
  const { project, projectSummary, mutate, setNotice } = input;
  const goalMode = project?.goals?.dayMode ?? "local";
  const goalScope = project?.goals?.scope ?? "manuscript";
  const [goalClockTick, setGoalClockTick] = useState(0);
  const [goalZone, setGoalZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  // Resolve the loaded preference and its day together. A local-day state
  // initialized before an UTC project opens can overwrite its saved baseline.
  const goalDay = useMemo(() => goalDate(new Date(), goalMode, goalZone),
    [goalMode, goalScope, goalZone, goalClockTick, project?.id]);
  const goalContext = project ? `${project.id}:${goalScope}:${goalMode}:${goalMode === "local" ? goalZone : "UTC"}` : "";
  const previousGoalContext = useRef<{projectId: string; context: string} | null>(null);
  const [goalBaseline, setGoalBaseline] = useState<{ projectId: string; context: string; date: string; words: number } | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      setGoalZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
      setGoalClockTick((tick) => tick + 1);
    };
    const schedule = () => {
      refresh();
      const date = new Date();
      const midnight = goalMode === "utc"
        ? new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1))
        : new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
      timer = setTimeout(schedule, Math.min(60_000, midnight.getTime() - date.getTime() + 50));
    };
    const onFocus = () => { clearTimeout(timer); schedule(); };
    schedule();
    window.addEventListener("focus", onFocus);
    return () => { clearTimeout(timer); window.removeEventListener("focus", onFocus); };
  }, [goalMode]);
  useEffect(() => {
    if (!project) { setGoalBaseline(null); previousGoalContext.current = null; return; }
    const key = goalBaselineKey(project);
    const saved = readGoalBaseline(key);
    const baseline = chooseBaseline({ saved, projectId: project.id, context: goalContext, previous: previousGoalContext.current,
      dayMode: goalMode, zone: goalZone, day: goalDay, currentWords: goalWords(project) });
    writeGoalBaseline(key, {...baseline,timeZone: goalMode === "utc" ? "UTC" : goalZone});
    previousGoalContext.current = {projectId: project.id,context: goalContext};
    setGoalBaseline({ projectId: project.id, context: goalContext, ...baseline });
    // Capture only on opening/day/profile changes, never on each writing edit.
  }, [project?.id, goalDay, goalContext]);
  const scopedWords = goalScope === "manuscript-and-fragments" ? projectSummary?.allWords ?? 0 : projectSummary?.manuscriptWords ?? 0;
  const goals = project ? goalStatus(project, goalDay,
    goalBaseline?.projectId === project.id && goalBaseline.context === goalContext && goalBaseline.date === goalDay
      ? goalBaseline.words : scopedWords, scopedWords) : {};
  const hasGoals = Boolean(goals.daily || goals.total || goals.daysLeft !== undefined);
  const patchGoalPreference = (key: "scope", value: string) => {
    if (value !== "manuscript" && value !== "manuscript-and-fragments") return;
    mutate((p) => ({ ...p, goals: { ...p.goals, [key]: value } }), undefined, { label: "Change goal", undo: true, group: "goal" });
    setNotice("Goal settings changed -- daily progress starts from the current word count.");
  };
  // A refused value comes back as the line to show beside its box: the banner would sit behind Settings.
  const patchGoal = (key: "totalWords" | "dailyWords" | "deadline", value: string): string | undefined => {
    // A year typed half way ("20") is a whole date to the box, but no deadline.
    if (key === "deadline" && value && (!isValidGoalDeadline(value) || value < "1000")) return "Enter a valid deadline date.";
    if (key !== "deadline" && value && (!Number.isSafeInteger(Number(value)) || Number(value) <= 0))
      return "Writing goals must be positive whole numbers.";
    mutate((p) => {
      const next = { ...p.goals };
      if (!value) delete next[key];
      else if (key === "deadline") next.deadline = value;
      else next[key] = Number(value);
      return { ...p, goals: Object.keys(next).length ? next : undefined };
      // A group for each goal: one saved by leaving its box must not fold into the change made by that same click.
    }, undefined, { label: "Change goal", undo: true, group: `goal.${key}` });
  };
  return { goalScope, goalDay, goalBaseline, scopedWords, goals, hasGoals, patchGoal, patchGoalPreference };
}
