// The toolbar's groups: each lives in its own file under ./groups and collects itself in ./registry.
import type { ReactNode, RefObject, Dispatch, SetStateAction } from "react";
import type { Editor } from "@tiptap/react";
import type { LucideIcon } from "lucide-react";
import type { AppContext } from "../actions/context";
import type { DropdownOption } from "../components/Dropdown";
import type { ProseIssue } from "../editor/proseCheck";
import type { PageLayout } from "../editor/formatting";
import type { DocumentSettings } from "../research/types";
import type { Entry } from "../model";

/** The panels a toolbar button can open ("more" is the bar's own overflow menu). */
export type ToolbarPanel = "spacing" | "more" | "aids" | "outline" | "table" | "colour";

/** One icon button on the bar (a labelled row inside More). */
export type IconButtonSpec = {
  label: string;
  icon: LucideIcon;
  /** Set on a toggle only: it becomes `aria-pressed`. */
  active?: boolean;
  disabled?: boolean;
  /** The key, shown with the name. */
  hint?: string;
  /** Rendered as `data-toolbar-button`, so code can find the button. */
  id?: string;
  /** A press does not close More by itself. */
  stays?: true;
  run: () => void;
};

/** One row of a toolbar menu (ToolbarMenu). A row that sets `checked` makes the whole menu a choice. */
export type ToolbarMenuRow = {
  id: string;
  label: string;
  /** The row's accessible name, when it should say more than the label. */
  ariaLabel?: string;
  icon?: LucideIcon;
  checked?: boolean;
  disabled?: boolean;
  run(): void;
};

/** What a group needs to draw itself: the editor, the app context, and the writer's toolbar state. */
export type ToolbarContext = {
  editor: Editor;
  /** What actions can reach in this writer (Writer's `actionCtx`). */
  ctx: AppContext;
  /** True while the group is drawn as rows of the More menu. */
  inMore: boolean;
  /** An icon button that takes part in the More menu and shows its key hint there. */
  icon: (button: IconButtonSpec) => ReactNode;
  /** A button that opens a popover panel. */
  panel: (id: ToolbarPanel, label: string, Icon: LucideIcon, body: ReactNode) => ReactNode;
  /** `{ "data-popover-item": "" }` inside More, nothing on the bar. */
  mp: { "data-popover-item"?: string };
  /** Class of an icon button: a bar slot, or a More row. */
  ic: string;
  /** The label span (and its shortcut inside More) of a button. */
  lab: (label: string) => ReactNode;
  setPanel: Dispatch<SetStateAction<ToolbarPanel | null>>;
  item: Entry;
  layout: PageLayout;
  /** The scale the page is drawn at against the zoom: 1 outside Page view and when the page is drawn at the
   * size the zoom says; in split view the focused writing pane's own scale. */
  fitScale: number;
  setLayout: (patch: Partial<PageLayout>) => void;
  documentSettings: Partial<DocumentSettings> | undefined;
  paragraphValue: string;
  paragraphAttrs: Record<string, any>;
  setParagraphFormat: (name: string, value: string) => boolean;
  fontValue: string;
  documentFontOptions: DropdownOption<string>[];
  size: number;
  setSize: (n: number) => boolean;
  line: number;
  tableActive: boolean;
  fileInputRef: RefObject<HTMLInputElement | null>;
  imageButtonRef: RefObject<HTMLButtonElement | null>;
  altInputRef: RefObject<HTMLInputElement | null>;
  pendingFile: File | null;
  /** The popover is open to edit the alt text of the picture already selected in the text. */
  editingAlt: boolean;
  altText: string;
  setAltText: (text: string) => void;
  isInsertingImage: boolean;
  handleFileChange: (files: File[]) => void;
  handleCancelImage: () => void;
  handleCommitImage: () => void | Promise<void>;
  focusMode: boolean;
  onToggleFocusMode?: () => void;
  proseCheck: boolean;
  onToggleProseCheck?: () => void;
  proseIssues: ProseIssue[];
  dismissedIssues: Set<string>;
  setDismissedIssues: Dispatch<SetStateAction<Set<string>>>;
  prosePending: boolean;
  proseUnavailable: boolean;
  prosePage: number;
  setProsePage: Dispatch<SetStateAction<number>>;
};

export type ToolbarGroupDef = {
  id: string;
  /** Left-to-right place on the bar. */
  order: number;
  /** 1 moves into More first; "always" never moves. */
  overflowRank: number | "always";
  /** Off until the writer ticks it in Customise toolbar. */
  optional?: true;
  /** Never hidden and never has a divider before it. */
  fixed?: true;
  /** Belongs at the end of the bar: More stands before it and it takes the free space. */
  end?: true;
  render: (t: ToolbarContext) => ReactNode;
};

/** A finger is what points here (a tablet), not a mouse or a trackpad. */
export const coarsePointer = () => !!globalThis.matchMedia?.("(pointer: coarse)").matches;

const groups: ToolbarGroupDef[] = [];

export function defineToolbarGroup(def: ToolbarGroupDef): ToolbarGroupDef {
  if (!groups.some((g) => g.id === def.id)) groups.push(def);
  return def;
}

/** The groups the files declare, left to right (without More). */
export function toolbarGroups(): ToolbarGroupDef[] {
  return [...groups].sort((a, b) => a.order - b.order);
}

export function getToolbarGroup(id: string): ToolbarGroupDef | undefined {
  return groups.find((g) => g.id === id);
}

export const FONT_FACES = [
  "Futura, system-ui, sans-serif",
  "Arial, sans-serif",
  "Helvetica, sans-serif",
  "Verdana, sans-serif",
  "Georgia, serif",
  "Times New Roman, serif",
  "Courier New, monospace",
];

export function withCurrent(
  options: DropdownOption<string>[],
  value: string,
  label: string,
): DropdownOption<string>[] {
  return options.some((option) => option.value === value)
    ? options
    : [...options, { value, label }];
}
