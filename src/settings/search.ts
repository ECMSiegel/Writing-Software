// What Settings search finds, and in which of its two lists. The words are read by the one rule, search/match.ts.
import { getAction } from "../actions/registry";
import { matchTier } from "../search/match";
import { wordsFor } from "../search/words";
import type { BLOCKS } from "./pageConfig";
import type { SettingDef } from "./store";

type Block = (typeof BLOCKS)[number];
/** A row that leads to something Settings does not own. It is found only while its command exists. */
export type Pointer = { label: string; where: "Document setup" | "Research" | "Export"; actionId: string; words?: string[] };
export type Result = { def: SettingDef<unknown> } | { block: Block } | { pointer: Pointer };

const setup = (section: string, label: string, words?: string[]): Pointer =>
  ({ label, where: "Document setup", actionId: `documentSetup.${section}`, words });
const research = (label: string, words?: string[]): Pointer => ({ label, where: "Research", actionId: "go:research", words });
// `words`: what these rows were called and found by while they stood in Settings, and what people type for them.
const POINTERS: Pointer[] = [
  setup("paper", "Margins", ["page setup"]),
  setup("paper", "Paper size", ["page size", "letter", "a4"]),
  setup("text", "Typeface", ["font", "document typeface", "on-screen typeface", "installed"]),
  setup("text", "Line spacing", ["double space", "single space"]),
  setup("text", "Paragraphs", ["paragraph look", "first-line indent", "space between", "block"]),
  setup("text", "Hyphenate words", ["hyphens", "hyphenation", "line breaks"]),
  setup("header-footer", "Page header", ["header text", "running", "different first page"]),
  setup("header-footer", "Page footer", ["footer text", "running", "different first page"]),
  setup("page-numbers", "Page number style", ["page x of y", "page numbers", "total", "position"]),
  setup("page-numbers", "Body starts at", ["roman", "front matter", "preface", "i ii iii", "restart", "numbering"]),
  setup("writing-view", "Page view", ["continuous"]),
  setup("writing-view", "Rulers", ["top ruler", "side ruler"]),
  // A build that withdraws the scrolling view has nothing to point at (defs/scrollThroughSections.ts).
  ...(import.meta.env.VITE_SC_DISABLED === "1" ? [] : [setup("writing-view", "Scroll through sections", ["continuous", "manuscript", "all sections"])]),
  setup("writing-view", "Line length", ["column", "width", "characters", "measure", "continuous"]),
  research("Citation style", ["APA", "Chicago", "references", "bibliography"]),
  research("Note placement", ["footnotes", "endnotes"]),
  research("Note numbering", ["restart", "each section", "continuous"]),
  { label: "Contents", where: "Export", actionId: "exportDocument", words: ["table of contents", "toc", "headings"] },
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
