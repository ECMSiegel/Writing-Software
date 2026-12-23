import { invoke } from "@tauri-apps/api/core";
import { hintFor } from "../actions/registry";
import { formatChord } from "../shortcuts/chords";
import { desktop } from "../storage";

export type ClipboardAction = "cut" | "copy" | "paste" | "pastePlain";
export type ClipboardItemLike = Pick<ClipboardItem, "types" | "getType">;

/** Everything the four actions touch, so a test can stand in for the Mac and the browser. */
export type ClipboardEnv = {
  desktop: boolean;
  /** The Mac app's own command (src-tauri/src/clipboard.rs). */
  invoke(name: "cut" | "copy" | "paste" | "pasteAsPlainText"): Promise<void>;
  /** Missing where the browser has no way to read the clipboard. */
  read?(): Promise<ClipboardItemLike[]>;
  readText?(): Promise<string>;
  execCommand(name: "cut" | "copy"): boolean;
  /** Fires a paste event with this data at whatever has the focus. */
  deliver(data: { html?: string; text: string }): void;
  now(): number;
  /** The key of "Paste without formatting", or "" while it has none. */
  plainKeyHint(): string;
};

const PLAIN_PASTE_MS = 1000;
let plainPending: (() => boolean) | null = null;

function armPlainPaste(now: () => number) {
  const sent = now();
  plainPending = () => now() - sent < PLAIN_PASTE_MS;
}

/**
 * True when the paste now arriving was asked for without formatting: once per plain paste, and only within a
 * second of it. The paste event itself does not say so (ProseMirror goes by its own Shift key tracking).
 */
export function plainPasteArmed(): boolean {
  const armed = plainPending?.() ?? false;
  plainPending = null;
  return armed;
}

/** What to tell the writer when the browser will not hand over a paste with its look. */
export function pasteKeyMessage(): string {
  return `Press ${formatChord({ key: "v", meta: true })} to paste with its look.`;
}

const refusedMessage = (name: string) => `The browser did not allow ${name} from the menu.`;

function refusedPlainMessage(key: string): string {
  return refusedMessage("paste") + (key ? ` Press ${key} to paste without formatting.` : "");
}

async function readPart(items: ClipboardItemLike[], type: string): Promise<string | undefined> {
  const item = items.find((i) => i.types.includes(type));
  return item && (await item.getType(type)).text();
}

/** The clipboard's look and words, or null when it is empty. Throws when the browser will not hand them over. */
async function readRich(env: ClipboardEnv): Promise<{ html?: string; text: string } | null> {
  if (!env.read) throw new Error("no clipboard.read");
  const items = await env.read();
  const html = await readPart(items, "text/html");
  const text = await readPart(items, "text/plain");
  if (html !== undefined) return { html, text: text ?? "" };
  if (text !== undefined) return { text };
  if (items.some((i) => i.types.length)) throw new Error("no text on the clipboard");
  return null;
}

async function runInMacApp(env: ClipboardEnv, action: ClipboardAction): Promise<void> {
  // The flag goes up before the command is sent: the paste event can arrive before the answer does.
  if (action === "pastePlain") armPlainPaste(env.now);
  try {
    await env.invoke(action === "pastePlain" ? "pasteAsPlainText" : action);
  } catch (error) {
    if (action === "pastePlain") plainPending = null;
    throw error instanceof Error ? error : new Error(String(error));
  }
}

async function runInBrowser(env: ClipboardEnv, action: ClipboardAction): Promise<void> {
  if (action === "cut" || action === "copy") {
    if (!env.execCommand(action)) throw new Error(refusedMessage(action));
    return;
  }
  if (action === "paste") {
    // Never readText here: a paste that cannot keep its look is refused, not quietly made plain.
    const data = await readRich(env).catch(() => {
      throw new Error(pasteKeyMessage());
    });
    if (data) env.deliver(data);
    return;
  }
  let text: string;
  try {
    if (!env.readText) throw new Error("no clipboard.readText");
    text = await env.readText();
  } catch {
    throw new Error(refusedPlainMessage(env.plainKeyHint()));
  }
  if (!text) return;
  // The event is handled before deliver returns, so the flag never outlives this paste.
  armPlainPaste(env.now);
  try {
    env.deliver({ text });
  } finally {
    plainPending = null;
  }
}

/** Nothing is awaited before the clipboard is asked: a browser answers only inside the click. */
export async function runClipboardWith(env: ClipboardEnv, action: ClipboardAction): Promise<void> {
  if (action === "paste" || action === "pastePlain") plainPending = null;
  await (env.desktop ? runInMacApp(env, action) : runInBrowser(env, action));
}

function realEnv(): ClipboardEnv {
  const clipboard = (globalThis.navigator as Navigator | undefined)?.clipboard as Clipboard | undefined;
  return {
    desktop,
    invoke: (name) => invoke("clipboard_action", { name }),
    // "unsanitized" gives the same HTML as the paste key does. Without it Chrome rewrites the HTML and drops
    // the marks Word's footnotes are known by. Browsers that do not know the option ignore it.
    read: clipboard?.read
      ? () => (clipboard.read as (options: { unsanitized: string[] }) => Promise<ClipboardItem[]>).call(clipboard, { unsanitized: ["text/html"] })
      : undefined,
    readText: clipboard?.readText ? () => clipboard.readText() : undefined,
    execCommand: (name) => document.execCommand(name),
    deliver: ({ html, text }) => {
      const clipboardData = new DataTransfer();
      if (html !== undefined) clipboardData.setData("text/html", html);
      clipboardData.setData("text/plain", text);
      (document.activeElement ?? document.body).dispatchEvent(
        new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
      );
    },
    now: () => Date.now(),
    plainKeyHint: () => hintFor("pasteWithoutFormatting"),
  };
}

/**
 * Cut, copy and both pastes from our own menus. Put the focus back in the text first and await nothing before
 * this. A rejection's message is written for the writer.
 */
export function runClipboard(action: ClipboardAction): Promise<void> {
  return runClipboardWith(realEnv(), action);
}

// The browser preview only: lets a spec call it (never set in the Mac app).
if (!desktop) (globalThis as { __runClipboard?: typeof runClipboard }).__runClipboard = runClipboard;
