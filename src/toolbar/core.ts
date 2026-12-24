// The toolbar's groups: each lives in its own file under ./groups and collects itself in ./registry.
import type { ReactNode, RefObject, ChangeEvent, Dispatch, SetStateAction } from "react";
import type { Editor } from "@tiptap/react";
import type { LucideIcon } from "lucide-react";
import type { AppContext } from "../actions/context";
import type { DropdownOption } from "../components/Dropdown";
import type { ProseIssue } from "../editor/proseCheck";
import type { PageLayout } from "../editor/formatting";
import type { DocumentSettings } from "../research/types";
import type { Entry } from "../model";

/** The panels a toolbar button can open ("more" is the bar's own overflow menu). */
export type ToolbarPanel = "spacing" | "setup" | "more" | "aids" | "outline" | "table" | "colour";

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
  /** A button that opens a popover panel; `align` as PanelButton's. */
  panel: (id: ToolbarPanel, label: string, Icon: LucideIcon, body: ReactNode, align?: "start" | "end") => ReactNode;
  /** `{ "data-popover-item": "" }` inside More, nothing on the bar. */
  mp: { "data-popover-item"?: string };
  /** Class of an icon button: a bar slot, or a More row. */
  ic: string;
  /** The label span (and its shortcut inside More) of a button. */
  lab: (label: string) => ReactNode;
  setPanel: Dispatch<SetStateAction<ToolbarPanel | null>>;
  item: Entry;
  layout: PageLayout;
  /** The scale the page is drawn at against the zoom (WS-3): 1 outside Page view and when the page is drawn at the
   * size the zoom says; in split view the focused writing pane's own scale. */
  fitScale: number;
  setLayout: (patch: Partial<PageLayout>) => void;
  documentSettings: Partial<DocumentSettings> | undefined;
  onDocumentSettingsChange?: (patch: Partial<DocumentSettings>) => void;
  paragraphValue: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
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
  handleFileChange: (e: ChangeEvent<HTMLInputElement>) => void;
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
  rulerShown: boolean;
  sideRulerShown: boolean;
  toggleRuler: (which: "top" | "side") => void;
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

/** The More menu is the bar's own, drawn by Writer; it only has a place in the order. */
export const MORE_ORDER = 150;

const groups: ToolbarGroupDef[] = [];

export function defineToolbarGroup(def: ToolbarGroupDef): ToolbarGroupDef {
  if (!groups.some((g) => g.id === def.id)) groups.push(def);
  return def;
}

/** The groups the files declare, left to right (without More). */
export function toolbarGroups(): ToolbarGroupDef[] {
  return [...groups].sort((a, b) => a.order - b.order);
}

/** Every id on the bar, left to right, with More in its place. */
export function toolbarOrder(): string[] {
  const entries = [...toolbarGroups().map((g) => ({ id: g.id, order: g.order })), { id: "more", order: MORE_ORDER }];
  return entries.sort((a, b) => a.order - b.order).map((e) => e.id);
}

/** Groups that move into More first, least important first. */
export function overflowOrder(): string[] {
  return toolbarGroups()
    .filter((g): g is ToolbarGroupDef & { overflowRank: number } => g.overflowRank !== "always")
    .sort((a, b) => a.overflowRank - b.overflowRank)
    .map((g) => g.id);
}

export function alwaysVisible(): string[] {
  return toolbarGroups().filter((g) => g.overflowRank === "always").map((g) => g.id);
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
