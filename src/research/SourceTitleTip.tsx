import { cloneElement, useEffect, useState, type ReactElement, type Ref } from "react";
import { OverflowTip } from "../components/OverflowTip";

/**
 * The shared tip for a source row whose name is cut. The row button itself fits the panel; its inner
 * `.source-title` is what is cut, so it is measured here (in a ResizeObserver on the row, and when the name changes,
 * never in the focus handler) and handed to OverflowTip as `always`, current before focus arrives.
 */
export function SourceTitleTip({ label, children }: { label: string; children: ReactElement<{ ref?: Ref<HTMLElement> }> }) {
  const [row, setRow] = useState<HTMLElement | null>(null);
  const [cut, setCut] = useState(false);
  useEffect(() => {
    if (!row) return;
    const measure = () => {
      const title = row.querySelector<HTMLElement>(".source-title");
      setCut(!!title && title.scrollWidth > title.clientWidth + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [row, label]);
  return <OverflowTip label={label} always={cut}>{cloneElement(children, { ref: setRow })}</OverflowTip>;
}
