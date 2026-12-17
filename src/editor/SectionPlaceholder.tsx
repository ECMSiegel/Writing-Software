import type { CSSProperties } from "react";

/** SC-8: a section with no live editor keeps its place in the scroll at its last measured (or estimated) height. */
export function SectionPlaceholder({ height }: { height: number }) {
  return (
    <div
      className="section-placeholder measured-block"
      aria-hidden="true"
      style={{ "--measured-height": `${Math.max(0, height)}px` } as CSSProperties}
    />
  );
}
