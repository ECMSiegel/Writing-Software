// What Settings search finds, and in which of its two lists. The words are read by the one rule, search/match.ts.
import { getAction } from "../actions/registry";
import { matchTier } from "../search/match";
import { wordsFor } from "../search/words";
import type { BLOCKS } from "./pageConfig";
import type { SettingDef } from "./store";

type Block = (typeof BLOCKS)[number];
/** A row that leads to something Settings does not own. It is found only while its command exists. */
export type Pointer = { label: string; where: "Document setup" | "Research"; actionId: string; words?: string[] };
export type Result = { def: SettingDef<unknown> } | { block: Block } | { pointer: Pointer };

const setup = (section: string, label: string, words?: string[]): Pointer =>
  ({ label, where: "Document setup", actionId: `documentSetup.${section}`, words });
const research = (label: string): Pointer => ({ label, where: "Research", actionId: "go:research" });
const POINTERS: Pointer[] = [
  setup("paper", "Margins", ["page setup"]),
  setup("paper", "Paper size", ["page size", "letter", "a4"]),
  setup("text", "Typeface", ["font"]),
  setup("text", "Line spacing", ["double space", "single space"]),
  setup("text", "Paragraphs", ["indent"]),
  setup("text", "Hyphenate words"),
  setup("header-footer", "Page header"),
  setup("header-footer", "Page footer"),
  setup("page-numbers", "Page number style"),
  setup("page-numbers", "Body starts at"),
  setup("writing-view", "Page view"),
  setup("writing-view", "Rulers"),
  // A build that withdraws the scrolling view has nothing to point at (defs/scrollThroughSections.ts).
  ...(import.meta.env.VITE_SC_DISABLED === "1" ? [] : [setup("writing-view", "Scroll through sections")]),
  setup("writing-view", "Line length"),
  research("Citation style"),
  research("Note placement"),
  research("Note numbering"),
];

/** `answers` are found by a name or keyword; `mentioned` only with help from an explanation. Order is kept. */
export function rankSettings(defs: SettingDef<unknown>[], blocks: Block[], needle: string): { answers: Result[]; mentioned: Result[] } {
  const answers: Result[] = [];
  const mentioned: Result[] = [];
  const add = (result: Result, strong: string[], help?: string[]) => {
    const tier = matchTier(needle, strong, help);
    if (tier) (tier === 1 ? answers : mentioned).push(result);
  };
  for (const def of defs)
    add({ def }, [def.label, def.group, ...(def.keywords ?? []), ...wordsFor("setting:" + def.id)], def.help ? [def.help] : []);
  for (const block of blocks) add({ block }, [block.label, ...block.keywords], block.help);
  for (const pointer of POINTERS)
    if (getAction(pointer.actionId)) add({ pointer }, [pointer.label, ...(pointer.words ?? [])]);
  return { answers, mentioned };
}
