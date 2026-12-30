// Settings search asks the Research panel for its Citation style section. Apart from the panel, which loads later.
const ASKED = "research-citation-style";
let asked = false;

/** Shows the section at once when the panel is drawn, else when it next is. */
export function askForCitationStyle(): void {
  asked = true;
  window.dispatchEvent(new Event(ASKED));
}

/** Runs `show` for a request that waits and for each later one; returns how to stop. */
export function onCitationStyleAsked(show: () => void): () => void {
  const take = () => {
    if (!asked) return;
    asked = false;
    show();
  };
  take();
  window.addEventListener(ASKED, take);
  return () => window.removeEventListener(ASKED, take);
}
