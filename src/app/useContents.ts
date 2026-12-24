import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { headingsOf } from "../editor/headings";
import type { Project } from "../model";
import { contentsOf, type ContentsItem } from "../organization/contents";
import type { Destination } from "./destinations";
import { showPassage } from "./useSectionScroll";

/** H2: the headings the Contents row and page list, and the way from a line of the page to its heading. */
export function useContents({ project, destination, setDestination, visit }: {
  project: Project | null;
  destination: string;
  setDestination: (to: Destination) => void;
  visit: (id: string, caret: "start" | "keep", after?: (editor: Editor) => void) => boolean;
}): { items: ContentsItem[]; count: number; goTo(item: ContentsItem): void } {
  const items = project ? contentsOf(project) : [];
  const count = items.length;
  useEffect(() => {
    if (destination === "contents" && !count) setDestination("manuscript");
  }, [destination, count]);
  // The writing is not drawn while the page is, so the visit waits for the manuscript, then asks
  // again each frame until the section's editor is there to select the heading in.
  const wanted = useRef<ContentsItem | null>(null);
  const [asked, setAsked] = useState(0);
  const latestVisit = useRef(visit);
  latestVisit.current = visit;
  useEffect(() => {
    const item = wanted.current;
    if (!item || destination !== "manuscript") return;
    wanted.current = null;
    const show = (editor: Editor) => {
      const at = headingsOf(editor.state.doc)[item.ordinal]?.pos;
      if (at !== undefined) showPassage(editor, { from: at + 1, to: at + editor.state.doc.nodeAt(at)!.nodeSize - 1 });
    };
    let frame = 0;
    let tries = 0;
    const ask = () => {
      if (!latestVisit.current(item.entryId, "keep", show) && ++tries < 60) frame = requestAnimationFrame(ask);
    };
    ask();
    return () => cancelAnimationFrame(frame);
  }, [asked, destination, project?.id]);
  const goTo = (item: ContentsItem) => {
    wanted.current = item;
    setAsked((n) => n + 1);
    setDestination("manuscript");
  };
  return { items, count, goTo };
}
