import { useLayoutEffect, useRef, type RefObject } from "react";
import { animatesNow } from "../inputMode";
import { slideFrom } from "../motion";

/** Folding a list closes the gap: call `before()` just ahead of the change of `key`, and each child of
 *  `container` on screen, before the change or after, slides from where it stood. A pointer only, never a key. */
export function useFoldSlide(container: RefObject<HTMLElement | null>, key: unknown) {
  const stood = useRef<(readonly [Element, DOMRect])[]>([]);
  useLayoutEffect(() => {
    for (const [el, old] of stood.current.splice(0)) {
      if ([old, el.getBoundingClientRect()].some((r) => r.top < window.innerHeight && r.bottom > 0)) slideFrom(el, old);
    }
  }, [key]);
  return {
    before() {
      const moving = animatesNow() ? container.current?.children : undefined;
      stood.current = Array.from(moving ?? [], (el) => [el, el.getBoundingClientRect()] as const);
    },
  };
}
