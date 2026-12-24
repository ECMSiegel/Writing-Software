import { useEffect, type MutableRefObject } from "react";
import { installInputMode, lastInput, noteInput } from "../inputMode";
import "../components/key-instant.css";

// Last input was a pointer (not a key): a pointer open animates, a key open
// never does. Focus-visible cannot tell: the editor always matches it, and
// WebKit does not focus a clicked button. The answer is inputMode's, in the
// shape of a ref; one object for the life of the app.
const pointerInput: MutableRefObject<boolean> = {
  get current() { return lastInput() === "pointer"; },
  set current(pointer: boolean) { noteInput(pointer ? "pointer" : "key"); },
};

export function usePointerInput(): MutableRefObject<boolean> {
  useEffect(() => installInputMode(), []);
  return pointerInput;
}
