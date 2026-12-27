import { createElement, useEffect, useState } from "react";
import {
  DEFAULT_PROSE_RULES,
  PROSE_RULES,
  type ProseRules,
} from "../../editor/proseCheck";
import { CheckboxListRow } from "../../components/CheckboxListRow";
import { defineSetting } from "../store";

function parseRules(raw: unknown): ProseRules | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const value = raw as Record<string, unknown>;
  return Object.fromEntries(
    PROSE_RULES.map((rule) => [
      rule,
      typeof value[rule] === "boolean"
        ? value[rule]
        : DEFAULT_PROSE_RULES[rule],
    ]),
  ) as ProseRules;
}

function parseWords(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw) || raw.some((word) => typeof word !== "string"))
    return undefined;
  return [...new Set(raw.map((word) => word.trim()).filter(Boolean))];
}

function RuleOptions({
  value,
  set,
}: {
  value: ProseRules;
  set: (value: ProseRules) => void;
}) {
  const labels: Record<keyof ProseRules, string> = {
    repeat: "Repeated words",
    passive: "Possible passive voice",
    filler: "Filler words",
    long: "Long sentences",
    adverbs: "Adverbs ending in -ly",
    cliches: "Common clichés",
    openers: "Repeated sentence openers",
  };
  return createElement(
    "div",
    { className: "stack gap-0", role: "list" },
    ...PROSE_RULES.map((rule) =>
      createElement(CheckboxListRow, {
        key: rule,
        label: labels[rule],
        checkboxLabel: labels[rule],
        checked: value[rule],
        grip: "none",
        onChange: (checked: boolean) => set({ ...value, [rule]: checked }),
      }),
    ),
  );
}

function WordListField({
  label,
  value,
  set,
}: {
  label: string;
  value: string[];
  set: (value: string[]) => void;
}) {
  const joined = value.join(", ");
  const [draft, setDraft] = useState(joined);
  useEffect(() => setDraft(joined), [joined]);
  const commit = () => set(parseWords(draft.split(","))!);
  return createElement("input", {
    type: "text",
    className: "settings-wide",
    "aria-label": label,
    value: draft,
    placeholder: "Words, comma separated",
    onChange: (event: { currentTarget: { value: string } }) =>
      setDraft(event.currentTarget.value),
    onBlur: commit,
    onKeyDown: (event: { key: string; preventDefault: () => void }) => {
      if (event.key === "Enter") {
        event.preventDefault();
        commit();
      } else if (event.key === "Escape" && draft !== joined) {
        // Escape closes Settings around this box, and a box that is taken away is never left.
        commit();
      }
    },
  });
}

export const proseRules = defineSetting<ProseRules>({
  id: "prose.rules",
  reach: "app",
  default: DEFAULT_PROSE_RULES,
  parse: parseRules,
  label: "Rules",
  tab: "writing",
  group: "Prose check",
  keywords: [
    "prose",
    "repeated words",
    "passive voice",
    "filler",
    "long sentences",
    "adverbs",
    "clichés",
    "openers",
  ],
  control: {
    kind: "custom",
    render: ({ value, set }) =>
      createElement(RuleOptions, {
        value: parseRules(value) ?? DEFAULT_PROSE_RULES,
        set: set as (value: ProseRules) => void,
      }),
  },
});

export const proseLongSentence = defineSetting<number>({
  id: "prose.longSentence",
  reach: "app",
  default: 40,
  parse: (raw) =>
    typeof raw === "number" && Number.isFinite(raw)
      ? Math.round(Math.min(200, Math.max(10, raw)))
      : undefined,
  label: "Long sentence threshold",
  tab: "writing",
  group: "Prose check",
  keywords: ["prose", "sentence", "length", "words", "threshold"],
  control: { kind: "number", min: 10, max: 200, step: 1, unit: "words" },
});

export const proseIgnore = defineSetting<string[]>({
  id: "prose.ignore",
  help: "Words and phrases Prose check never marks, in every project. Separate them with commas.",
  reach: "app",
  default: [],
  parse: parseWords,
  label: "Ignored words and phrases",
  tab: "writing",
  group: "Prose check",
  keywords: ["prose", "ignore", "word list", "phrases", "exceptions"],
  control: {
    kind: "custom",
    render: ({ value, set }) =>
      createElement(WordListField, {
        label: "Ignored words and phrases",
        value: parseWords(value) ?? [],
        set: set as (value: string[]) => void,
      }),
  },
});

export const proseProjectIgnore = defineSetting<string[]>({
  id: "prose.projectIgnore",
  help: "Words and phrases Prose check skips in this project only, such as names and terms of art. Separate them with commas.",
  reach: "project",
  default: [],
  parse: parseWords,
  label: "Ignored in this project",
  tab: "writing",
  group: "Prose check",
  keywords: [
    "prose",
    "ignore",
    "project",
    "word list",
    "phrases",
    "exceptions",
    "ignored words and phrases for this project",
  ],
  control: {
    kind: "custom",
    render: ({ value, set }) =>
      createElement(WordListField, {
        label: "Ignored in this project",
        value: parseWords(value) ?? [],
        set: set as (value: string[]) => void,
      }),
  },
  project: {
    get: (project) => parseWords(project.settings?.["prose.projectIgnore"]),
    set: (project, value) => ({
      ...project,
      settings: { ...project.settings, "prose.projectIgnore": value },
    }),
  },
});
