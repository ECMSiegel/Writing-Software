import { useEffect, useRef, useState } from "react";
import packageInfo from "../../../package.json";
import { ModalFrame } from "../ProjectDialogs";
import { defineOverlay } from "../overlays";
import { lastSeenVersion, rememberSeenVersion } from "../sessionState";
import { storage } from "../../storage";
import { useScrollFade } from "../../components/scrollFade";
import { changelogHighlights, changelogSection } from "../../updates/changelog";
import { openExternal } from "../../native/shell";

// FP40 changes this address when the repository is renamed on the remote.
const CHANGE_LOG_URL = "https://github.com/ECMSiegel/Personal-Word/releases";

function Notes({ text, highlights }: { text: string; highlights: string[] | null }) {
  const scroller = useRef<HTMLDivElement>(null);
  useScrollFade(scroller);
  return <div ref={scroller} className="update-notes" style={{ whiteSpace: highlights ? undefined : "pre-wrap", overflowY: "auto", maxHeight: "calc(100vh - 21rem)" }}>
      {highlights ? <ul>{highlights.map((line, index) => <li key={index}>{line}</li>)}</ul> : text}
    </div>;
}

function WhatsNew() {
  const [open, setOpen] = useState(false);
  const version = packageInfo.version;
  const notes = changelogSection(version);
  const highlights = changelogHighlights(version);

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
    <ModalFrame title={`What's new in Personal Word ${version}`} onCancel={() => setOpen(false)}>
      <Notes text={notes} highlights={highlights} />
      <div className="dialog-actions">
        <button type="button" className="settings-button" onClick={() => setOpen(false)}>Close</button>
        <button type="button" className="settings-button" onClick={() => { void openExternal(CHANGE_LOG_URL).catch(() => {}); }}>Full change log</button>
      </div>
    </ModalFrame>
  );
}

defineOverlay({ id: "whatsNew", render: () => <WhatsNew /> });
