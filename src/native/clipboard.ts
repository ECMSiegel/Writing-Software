import { invoke } from "@tauri-apps/api/core";
import type { Editor } from "@tiptap/core";
import { hintFor } from "../actions/registry";
import { editsHeld, noteRefusedEdit } from "../app/saveGate";
import { formatChord } from "../shortcuts/chords";
import { desktop } from "../storage";
import { timelineOf } from "../undo/timeline";

export type ClipboardAction = "cut" | "copy" | "paste" | "pastePlain";
export type ClipboardItemLike = Pick<ClipboardItem, "types" | "getType">;
export type ClipboardOptions = { projectId?: string; refuseTarget?: boolean };

/** Everything the four actions touch, so a test can stand in for the Mac and the browser. */
export type ClipboardEnv = {
  desktop: boolean;
  /** The Mac app's own command (src-tauri/src/clipboard.rs). */
  invoke(name: "cut" | "copy" | "paste" | "pasteAsPlainText"): Promise<void>;
  /** Missing where the browser has no way to read the clipboard. */
  read?(): Promise<ClipboardItemLike[]>;
  readText?(): Promise<string>;
  execCommand(name: "cut" | "copy"): boolean;
  /**
   * Remembers where a paste would land now. Asked later, it answers that element, or null once it is gone or its text
   * or selection is not what it was.
   */
  aim(options?: ClipboardOptions): () => Element | null;
  /** Fires a paste event with this data at `at`, or else at whatever has the focus. */
  deliver(data: { html?: string; text: string }, at?: Element): void;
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

const MOVED = "Nothing was pasted. The place you were pasting into changed.";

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

/**
 * Where the words of a read that has just ended go, or null while the page is held: the screen would show them and the
 * project refuse them, so they count as a refused change. Throws once the place is not what it was.
 */
function arrive(place: () => Element | null): Element | null {
  if (editsHeld()) {
    noteRefusedEdit();
    return null;
  }
  const at = place();
  if (!at) throw new Error(MOVED);
  return at;
}

async function runInBrowser(env: ClipboardEnv, action: ClipboardAction, options?: ClipboardOptions): Promise<void> {
  if (action === "cut" || action === "copy") {
    if (action === "cut" && editsHeld()) {
      noteRefusedEdit();
      return;
    }
    if (!env.execCommand(action)) throw new Error(refusedMessage(action));
    return;
  }
  if (action === "paste") {
    const place = env.aim(options);
    // Never readText here: a paste that cannot keep its look is refused, not quietly made plain.
    const data = await readRich(env).catch(() => {
      throw new Error(pasteKeyMessage());
    });
    const at = data && arrive(place);
    if (at) env.deliver(data, at);
    return;
  }
  // A browser can take its time over the read, and the writer is free to go elsewhere meanwhile.
  const place = env.aim(options);
  let text: string;
  try {
    if (!env.readText) throw new Error("no clipboard.readText");
    text = await env.readText();
  } catch {
    throw new Error(refusedPlainMessage(env.plainKeyHint()));
  }
  const at = arrive(place);
  if (!at) return;
  // An empty clipboard is delivered too: the paste handler of the writing says so.
  // The event is handled before deliver returns, so the flag never outlives this paste.
  armPlainPaste(env.now);
  try {
    env.deliver({ text }, at);
  } finally {
    plainPending = null;
  }
}

/** Nothing is awaited before the clipboard is asked: a browser answers only inside the click. */
export async function runClipboardWith(env: ClipboardEnv, action: ClipboardAction, options?: ClipboardOptions): Promise<void> {
  if (action === "paste" || action === "pastePlain") plainPending = null;
  if (env.desktop && options?.refuseTarget && (action === "paste" || action === "pastePlain")) throw new Error(MOVED);
  await (env.desktop ? runInMacApp(env, action) : runInBrowser(env, action, options));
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
    aim: (options) => {
      if (options?.refuseTarget) return () => null;
      const target = document.activeElement ?? document.body;
      const editor = (target as Element & { editor?: Editor }).editor;
      if (!editor) {
        if (!target.matches("input, textarea")) return () => target;
        // A text field takes made words only while it has the focus.
        const field = target as HTMLInputElement;
        const { value, selectionStart: from, selectionEnd: to } = field;
        return () =>
          document.activeElement === field && field.value === value && field.selectionStart === from && field.selectionEnd === to
            ? field
            : null;
      }
      const { doc, selection } = editor.state;
      const undoneBefore = new Set(options?.projectId ? timelineOf(options.projectId).undone.map((item) => item.id) : []);
      return () => {
        const newlyUndone = options?.projectId && timelineOf(options.projectId).undone.some((item) => !undoneBefore.has(item.id));
        return target.isConnected && !editor.isDestroyed && !editor.view.isDestroyed && editor.isEditable && !editor.view.composing &&
          !newlyUndone && editor.state.doc === doc && editor.state.selection.eq(selection) ? target : null;
      };
    },
    deliver: ({ html, text }, at) => {
      const clipboardData = new DataTransfer();
      if (html !== undefined) clipboardData.setData("text/html", html);
      clipboardData.setData("text/plain", text);
      const target = at ?? document.activeElement ?? document.body;
      const untaken = target.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
      // A made-up paste puts nothing into a text field by itself.
      if (untaken && text && target.matches("input, textarea")) document.execCommand("insertText", false, text);
      else if (untaken && text && target.matches(".ProseMirror")) throw new Error(MOVED);
    },
    now: () => Date.now(),
    plainKeyHint: () => hintFor("pasteWithoutFormatting"),
  };
}

/**
 * Cut, copy and both pastes from our own menus. Put the focus back in the text first and await nothing before
 * this. A rejection's message is written for the writer.
 */
export function runClipboard(action: ClipboardAction, options?: ClipboardOptions): Promise<void> {
  return runClipboardWith(realEnv(), action, options);
}

// The browser preview only: lets a spec call it (never set in the Mac app).
if (!desktop) (globalThis as { __runClipboard?: typeof runClipboard }).__runClipboard = runClipboard;
