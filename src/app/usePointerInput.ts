import { useEffect, useRef, type MutableRefObject } from "react";

// Last input was a pointer (not a key): a pointer open animates, a key open
// never does. Focus-visible cannot tell: the editor always matches it, and
// WebKit does not focus a clicked button.
export function usePointerInput(): MutableRefObject<boolean> {
  const pointerInput = useRef(false);
  useEffect(() => {
    const pointer = () => { pointerInput.current = true; };
    const key = () => { pointerInput.current = false; };
    window.addEventListener("pointerdown", pointer, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", pointer, true);
      window.removeEventListener("keydown", key, true);
    };
  }, []);
  return pointerInput;
}
