/** The Projects page in the web version: the foot's words on Google Drive, and the projects that are only there. */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { DialogResult } from "../app/ProjectDialogs";
import { OverflowTip } from "../components/OverflowTip";
import { useDrive } from "../drive/useDrive";
import { short, sizeWords } from "../drive/words";
import { wordsOf } from "../save-queue";
import { storageNote } from "../web/warnings";
import { formatDate } from "./outline";
import "./outline.css";

export function DriveFoot() {
  const drive = useDrive();
  const state = drive?.state ?? null;
  const offer = !!state && (!state.account || state.phase === "reconnect");
  const note = useRef<HTMLSpanElement>(null);
  // What a press here came to is said here.
  const [pressed, setPressed] = useState(false);
  // The button goes with a sign-in: the keyboard stays with the words that took its place.
  useLayoutEffect(() => {
    if (pressed && !offer && document.activeElement === document.body) note.current?.focus();
  }, [pressed, offer]);
  return (
    <>
      <span ref={note} tabIndex={-1}>{storageNote(state)}</span>
      {offer && (
        <>
          {" "}
          <button type="button" className="settings-text-action" onClick={() => { setPressed(true); drive!.store.signIn(); }}>
            {state.account ? "Sign in with Google" : "Sign in with Google to keep a copy in your Drive"}
          </button>
        </>
      )}
      {" "}
      <span role="status">{pressed ? state?.message : ""}</span>
    </>
  );
}

/**
 * The outline's own classes and first columns, so that names, dates and figures stand under its own; Open takes the
 * room of the columns Drive tells nothing of.
 */
function tracks(hasFolders: boolean): CSSProperties {
  const lead = `${hasFolders ? "[arrow] var(--slot) " : ""}[icon] var(--icon-size) [name] minmax(0, 1fr) [edited] var(--col-edited)`;
  return {
    "--outline-template":
      `${lead} [words] var(--col-words) [sections] var(--col-sections) [added] var(--col-added) [trash] var(--slot) [end]`,
    // As narrow as a phone the outline ends in its delete slot, too small for "Opening…": the dates stand further in.
    "--outline-template-narrow": `${lead} [sections] var(--col-words) [end]`,
  } as CSSProperties;
}

export function DriveProjects({ needle, hasFolders, dateStyle, onOpen, refresh }: {
  needle: string;
  /** The outline then has a slot for the arrows, which the names stand after. */
  hasFolders: boolean;
  dateStyle: "exact" | "relative";
  onOpen(id: string): void;
  refresh(): Promise<void>;
}) {
  const drive = useDrive();
  const [opening, setOpening] = useState<string | null>(null);
  const [line, setLine] = useState("");
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  const all = drive?.state.elsewhere ?? [];
  const rows = all
    .filter((e) => e.title.toLocaleLowerCase().includes(needle))
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  if (!drive || !rows.length) return null;

  const open = async (fileId: string, title: string) => {
    if (opening) return;
    setOpening(fileId);
    setLine(`Opening “${title}” from Google Drive…`);
    try {
      const id = await drive.store.openFromDrive(fileId);
      await refresh();
      // Left meanwhile: the project is in the list, and nobody is taken from what they went to.
      if (here.current) {
        setLine("");
        onOpen(id);
      }
    } catch (e) {
      setLine(`“${title}” could not be opened. ${wordsOf(e)}`);
    }
    setOpening(null);
  };

  return (
    <section className="stack gap-3" aria-label="In Google Drive">
      <h2 className="eyebrow">In Google Drive</h2>
      <div className="outline" role="list" style={tracks(hasFolders)}>
        <div className="outline-body">
          {rows.map((row) => {
            const title = row.title.trim() || "Untitled";
            return (
              <div className="row outline-row" role="listitem" key={row.fileId}>
                <OverflowTip label={title} rowFocus cut=".outline-title">
                  <span className="outline-name cluster">
                    <span className="outline-title">{title}</span>
                  </span>
                </OverflowTip>
                <span className="outline-cell col-edited">{formatDate(row.modifiedAt, dateStyle)}</span>
                <span className="outline-cell col-words">{sizeWords(row.bytes)}</span>
                {/* Not switched off while it works: the keyboard would be left on nothing. */}
                <button type="button" className="settings-text-action" style={{ gridColumn: "sections / end", justifySelf: "end" }}
                  aria-label={`Open ${short(title)} from Google Drive`} aria-disabled={!!opening || undefined}
                  onClick={() => void open(row.fileId, short(title))}>
                  {opening === row.fileId ? "Opening…" : "Open"}
                </button>
              </div>
            );
          })}
        </div>
      </div>
      <DialogResult text={line} />
    </section>
  );
}
