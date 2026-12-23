import type { RefObject } from "react";
import type { Editor } from "@tiptap/react";
import type { PageLayout } from "./formatting";
import type { BodyMap } from "./bodyRegistry";
import type { ScrollProps } from "./SectionSlots";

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

/** The slot for the writer's overlays. It draws nothing yet: C8 fills `where="scroll"`, C9 fills `where="edge"`. */
export function WriterOverlays(_props: WriterOverlaysProps): null {
  return null;
}
