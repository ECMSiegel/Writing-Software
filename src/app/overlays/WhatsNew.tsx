import { useEffect, useRef, useState } from "react";
import packageInfo from "../../../package.json";
import { ModalFrame } from "../ProjectDialogs";
import { defineOverlay } from "../overlays";
import { lastSeenVersion, rememberSeenVersion } from "../sessionState";
import { storage } from "../../storage";
import { useScrollFade } from "../../components/scrollFade";
import { changelogHighlights, changelogSection } from "../../updates/changelog";
import { openExternal } from "../../native/shell";

// The release page of the renamed repository (FP40).
const CHANGE_LOG_URL = "https://github.com/ECMSiegel/Writing-Software/releases";

function Notes({ text, highlights }: { text: string; highlights: string[] | null }) {
  const scroller = useRef<HTMLDivElement>(null);
  useScrollFade(scroller);
  return <div ref={scroller} className="update-notes" style={{ whiteSpace: highlights ? undefined : "pre-wrap", overflowY: "auto", maxHeight: "calc(100vh - 21rem)" }}>
      {/* Flush left, each point after a dash (owner, 2026-12-07): no list indent. */}
      {highlights ? <div role="list" className="whats-new-list stack gap-1">{highlights.map((line, index) => <p role="listitem" key={index}>{line}</p>)}</div> : text}
    </div>;
}

const openers = new Set<() => void>();
/** Opens What's new on demand (Settings > General > Updates); it then sits over whatever is open. */
export function showWhatsNew() {
  for (const open of openers) open();
}
/** Whether this version has notes to show. */
export const hasWhatsNew = () => changelogSection(packageInfo.version) !== null;

function WhatsNew() {
  const [open, setOpen] = useState(false);
  const version = packageInfo.version;
  const notes = changelogSection(version);
  const highlights = changelogHighlights(version);

  useEffect(() => {
    const open = () => setOpen(true);
    openers.add(open);
    return () => { openers.delete(open); };
  }, []);

  useEffect(() => {
    let active = true;
    const previous = lastSeenVersion();
    if (previous === version) return () => { active = false; };
    if (!notes) {
      rememberSeenVersion(version);
      return () => { active = false; };
    }
    const showForUpgrade = async () => {
      if (previous) {
        if (active) setOpen(true);
      } else {
        const listing = await storage.list();
        if (active && listing.projects.length > 0) setOpen(true);
      }
      rememberSeenVersion(version);
    };
    void showForUpgrade().catch(() => {
      // Retry next launch if the project library could not be read this time.
    });
    return () => { active = false; };
  }, [notes, version]);

  if (!open || !notes) return null;
  return (
    <ModalFrame title={`What's new in Writing Software ${version}`} focusClose onCancel={() => setOpen(false)}>
      <Notes text={notes} highlights={highlights} />
      <p className="whats-new-more">Find all the changes <a href={CHANGE_LOG_URL} onClick={(e) => { e.preventDefault(); void openExternal(CHANGE_LOG_URL).catch(() => {}); }}>here</a></p>
    </ModalFrame>
  );
}

defineOverlay({ id: "whatsNew", render: () => <WhatsNew /> });
