import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { Editor } from "@tiptap/react";
import type { Entry, Project } from "../model";
import type { Split } from "../split";
import type { ScrollProps, SectionBinding } from "../editor/WriterShell";
import { scrollSections, scrollState, scrollWanted, type ScrollState } from "./sectionScroll";
import { bindSection, createMounts, type MountToken } from "./mountRegistry";
import type { WriterBridge } from "./writerBridge";

type PageStatus = { current: number; total: number };

/** What App hands the mode (SC-7): its values, its write path and its setters. App only wires this hook. */
export type SectionScrollInput = {
  project: Project | null;
  item: Entry | undefined;
  writing: boolean;
  preview: boolean;
  split: Split | null;
  splitOn: boolean;
  editorEpoch: number;
  bridge: WriterBridge;
  registerEditor: (id: string, editor: Editor | null, token?: MountToken) => void;
  setActive: (id: string) => void;
  setPageStatus: Dispatch<SetStateAction<Record<string, PageStatus>>>;
};

/**
 * The mode's state for App's values: SC-5's table with the one entry pane counted, and "on" only when the caret's
 * section is one of the scrolled sections (a section left out of the project's order has no slot, so the ordinary
 * writer shows it).
 */
export function paneScrollState(input: {
  project: Project | null;
  item: Entry | undefined;
  writing: boolean;
  preview: boolean;
  split: Split | null;
  splitOn: boolean;
}, sections: Entry[]): ScrollState {
  const { project, item, split, splitOn } = input;
  const writingPanes = splitOn && split ? split.panes.filter((pane) => pane.kind === "entry").length : item ? 1 : 0;
  const state = scrollState({
    wanted: scrollWanted(project),
    writing: input.writing && !!item,
    preview: input.preview,
    writingPanes,
    activeKind: item?.kind,
  });
  return state === "on" && !sections.some((e) => e.id === item?.id) ? "inactive" : state;
}

/**
 * "Scroll through sections" in the one writing pane (SC-7): the state, and when it is "on" the shell's `scroll`
 * props, whose `bindSection` opens one mount per attachment of a section body and binds that section's writes,
 * editor registration, page status and focus to it. One set of mounts per open project, all revoked when it closes.
 */
export function useSectionScroll(input: SectionScrollInput) {
  const { project, item, editorEpoch, bridge, registerEditor, setActive, setPageStatus } = input;
  const projectId = project?.id ?? "";
  const sections = useMemo(() => (project ? scrollSections(project) : []), [project]);
  const state = paneScrollState(input, sections);
  // One registry per open project, keyed on its id alone; the epoch is read live through the bridge's ref.
  const mounts = useMemo(() => createMounts(() => bridge.editorEpochRef.current), [projectId]);
  useEffect(() => () => mounts.revokeAll(), [mounts]);
  // The latest binding of each section, so the pane's page status reaches the caret section's live mount.
  const bindings = useRef(new Map<string, SectionBinding>());
  const caretId = item?.id ?? "";
  const caret = useRef(caretId);
  caret.current = caretId;
  // SC-8: the ids kept live besides the caret's (SC-23's reveal fills it), and the shell's last live set.
  const [keep] = useState<ReadonlySet<string>>(() => new Set());
  const live = useRef<string[]>([]);
  const onLive = useCallback((ids: string[]) => { live.current = ids; }, []);
  const liveIds = useCallback(() => live.current, []);
  const scrollProps: ScrollProps | undefined = state !== "on" ? undefined : {
    entries: sections,
    caretId,
    viewId: caretId,
    onCaret: (id) => setActive(id),
    onViewSection: () => {},
    keep,
    onLive,
    bindSection: (entry) => {
      const binding = bindSection({
        mounts,
        bridge,
        projectId,
        mountEpoch: editorEpoch,
        registerEditor,
        setPageStatus: (id, s) =>
          setPageStatus((prev) => (prev[id]?.current === s.current && prev[id]?.total === s.total ? prev : { ...prev, [id]: s })),
        onCaret: (id) => setActive(id),
      }, entry);
      bindings.current.set(entry.id, binding);
      return binding;
    },
  };
  /** The pane's page status (the shell measures the caret's body): written through that section's live mount only. */
  const paneStatus = (s: PageStatus) => bindings.current.get(caret.current)?.onPageStatus(s);
  return { state, viewId: caretId, scrollProps, paneStatus, liveIds };
}

/**
 * SC-8 and SC-19 only: counts App's real project mutations and save enqueues into `window.__scCounts` in a
 * `VITE_SC_TRIAL=1` build. An ordinary build compiles it to nothing.
 */
export function countForTrial(kind: "mutate" | "enqueue"): void {
  if (import.meta.env.VITE_SC_TRIAL !== "1") return;
  const counts = ((window as unknown as { __scCounts?: Record<string, number> }).__scCounts ??= { mutate: 0, enqueue: 0 });
  counts[kind] += 1;
}
