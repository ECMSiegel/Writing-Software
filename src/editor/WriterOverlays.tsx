import { useMemo, type RefObject } from "react";
import type { Editor } from "@tiptap/react";
import type { PageLayout } from "./formatting";
import type { BodyMap } from "./bodyRegistry";
import type { ScrollProps } from "./SectionSlots";
import { CommentLayer } from "../comments/CommentLayer";
import { CommentRail } from "../comments/CommentRail";

/**
 * Where an overlay sits. `scroll` is the last child of `.writer-scroll` (it scrolls with the words; the
 * comment cards, C8). `edge` is beside the scroller inside `.writer` (it stays put; the comment rail, C9).
 */
export type OverlayPlace = "scroll" | "edge";

export type WriterOverlaysProps = {
  where: OverlayPlace;
  scrollerRef: RefObject<HTMLDivElement | null>;
  /** The `.editor-viewport` that holds the paper or the sections. */
  viewportRef: RefObject<HTMLDivElement | null>;
  scroll: ScrollProps | undefined;
  bodies: BodyMap;
  /** The one editor when scrolling through sections is off. */
  soleEditor: Editor | null;
  entryId: string;
  layout: PageLayout;
  /** One string of zoom, mode, paper, margins, scale, font, size and spacing: changes when the page is laid out again. */
  layoutKey: string;
};

/** The writer's overlays: `where="scroll"` mounts the comment cards (C8), `where="edge"` the comment rail (C9). */
export function WriterOverlays(props: WriterOverlaysProps) {
  // `scroll` is a new object at every draw; the editors stay the same while the same sections are on the page.
  const scrolling = !!props.scroll;
  const editors = useMemo<Record<string, Editor | null>>(() => {
    if (scrolling) {
      const out: Record<string, Editor | null> = {};
      for (const [id, body] of Object.entries(props.bodies)) out[id] = body.editor;
      return out;
    }
    return props.soleEditor ? { [props.entryId]: props.soleEditor } : {};
  }, [scrolling, props.bodies, props.soleEditor, props.entryId]);

  if (props.where === "edge") return <CommentRail editors={editors} scrollerRef={props.scrollerRef} />;
  return <CommentLayer editors={editors} viewportRef={props.viewportRef} layoutKey={props.layoutKey} viewedId={props.scroll?.viewId} />;
}
