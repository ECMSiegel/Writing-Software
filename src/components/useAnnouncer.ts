import { useEffect, useRef, useState } from "react";

/** The words of a live region, and how to say something in it. */
export function useAnnouncer(): [string, (text: string) => void] {
  const [announcement, setAnnouncement] = useState("");
  const frame = useRef(0);
  // Clear, then write on the next frame: the same text twice (e.g. "already last") is a
  // React no-op, and a screen reader re-reads a live region only when its text is rewritten.
  const announce = (text: string) => {
    cancelAnimationFrame(frame.current);
    setAnnouncement("");
    frame.current = requestAnimationFrame(() => setAnnouncement(text));
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return [announcement, announce];
}
