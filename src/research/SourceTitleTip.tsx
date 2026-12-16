import { cloneElement, useCallback, useEffect, useRef, useState, type ReactElement, type Ref } from "react";
import { OverflowTip } from "../components/OverflowTip";

/**
 * RS-14 (RS-D23): the shared tip for a source row whose name is cut. The row button itself fits the panel; its inner
 * `.source-title` is what is cut, so it is measured here (in a ResizeObserver on the row, and when the name changes,
 * never in the focus handler) and handed to OverflowTip as `always`, current before focus arrives.
 */
export function SourceTitleTip({ label, children }: { label: string; children: ReactElement<{ ref?: Ref<HTMLElement> }> }) {
  const [row, setRow] = useState<HTMLElement | null>(null);
  const [cut, setCut] = useState(false);
  const childRef = children.props.ref;
  const own = useRef(childRef);
  own.current = childRef;
  const setRef = useCallback((node: HTMLElement | null) => {
    setRow(node);
    const theirs = own.current;
    if (typeof theirs === "function") theirs(node);
    else if (theirs) (theirs as { current: HTMLElement | null }).current = node;
  }, []);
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
  return <OverflowTip label={label} always={cut}>{cloneElement(children, { ref: setRef })}</OverflowTip>;
}
