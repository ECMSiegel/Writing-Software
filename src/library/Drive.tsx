/** The Projects page in the web version: signing in, the foot's words on Google Drive, and the projects only there. */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from "react";
import { Check } from "lucide-react";
import { DialogResult } from "../app/ProjectDialogs";
import { postNotice } from "../components/noticeQueue";
import { OverflowTip } from "../components/OverflowTip";
import { useDrive } from "../drive/useDrive";
import { short, sizeWords } from "../drive/words";
import { wordsOf } from "../save-queue";
import { storageNote } from "../web/warnings";
import { formatDate } from "./outline";
import "./outline.css";

export function DriveFoot() {
  const state = useDrive()?.state ?? null;
  return <span>{storageNote(state)}</span>;
}

let told: (() => void) | undefined;
/** What a press came to is told in the app's notice, also when the page has been left meanwhile. */
function tell({ subscribe, snapshot }: NonNullable<ReturnType<typeof useDrive>>["store"]) {
  told?.();
  let over = false;
  const say = () => {
    const { phase, message } = snapshot();
    if (over || (phase === "signing-in" && !message)) return;
    over = true;
    told?.();
    if (message) postNotice({ text: message, first: true });
  };
  told = subscribe(say);
  say();
}

function SignIn({ label, onPress, left }: { label: string; onPress(): void; left(): void }) {
  const button = useRef<HTMLButtonElement>(null);
  // The link goes with a sign-in: the keyboard is not left on nothing.
  useLayoutEffect(() => () => {
    if (document.activeElement === button.current) queueMicrotask(left);
  }, []);
  return <button ref={button} type="button" className="settings-text-action" onClick={onPress}>{label}</button>;
}

function onLine(tell: () => void): () => void {
  addEventListener("online", tell);
  addEventListener("offline", tell);
  return () => {
    removeEventListener("online", tell);
    removeEventListener("offline", tell);
  };
}

/** In the room, and with the spacing, of the button it replaces: the toolbar's own edge is none. */
const PLACE = { "--edge": "var(--space-3)", minWidth: 0 } as CSSProperties;

/** Stands where the Mac app has "Import writing": signing in, or who is signed in. Nothing while Drive is out of reach. */
export function DriveLink({ next }: { next: RefObject<HTMLButtonElement | null> }) {
  const drive = useDrive();
  const online = useSyncExternalStore(onLine, () => navigator.onLine);
  if (!drive) return null;
  const { state: { account, phase }, store } = drive;
  // "off" with an account: the login service has not answered yet.
  if (phase === "unavailable" || (account && phase === "off")) return null;
  if (account && phase === "on") {
    if (!online) return null;
    const words = `Connected to ${account.email}`;
    return (
      <span className="library-import row" style={PLACE}>
        <Check size={16} aria-hidden="true" style={{ flex: "none" }} />
        <OverflowTip label={words}>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{words}</span>
        </OverflowTip>
      </span>
    );
  }
  return (
    <span className="library-import row" style={PLACE}>
      <SignIn label={account ? "Reconnect Google Drive" : "Sign into Google Drive"} left={() => next.current?.focus()}
        onPress={() => { store.signIn(); tell(store); }} />
    </span>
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
