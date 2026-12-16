import { scrollFadeRef } from "../components/scrollFade";
import type { Entry } from "../model";

/** The row of section names above the Read view; a click scrolls to that section. */
export function ReadSectionNav({ mode, sections, activeId }: { mode: "write" | "read"; sections: Entry[]; activeId?: string }) {
  return mode === "read" && sections.length > 1 ? (
    <nav className="proximity-nav" aria-label="Manuscript sections" ref={scrollFadeRef}>
      {sections.map((section) => (
        <button
          key={section.id}
          aria-label={"Jump to " + section.title}
          aria-current={section.id === activeId ? "location" : undefined}
          onClick={() =>
            document
              .getElementById("read-" + section.id)
              ?.scrollIntoView({
                behavior: window.matchMedia(
                  "(prefers-reduced-motion: reduce)",
                ).matches
                  ? "instant"
                  : "smooth",
                block: "start",
              })
          }
        >
          <span>{section.title}</span>
          <i aria-hidden="true" />
        </button>
      ))}
    </nav>
  ) : null;
}
