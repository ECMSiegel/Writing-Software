import type { Editor } from "@tiptap/react";
import type { Entry } from "../model";
import type { SectionBinding } from "../editor/WriterShell";
import { makeWriterHandlers, type WriterBridge } from "./writerBridge";

/** One attachment of one section's body in the mode (SC-7): who may publish for that section. */
export type MountToken = { projectId: string; entryId: string; epoch: number; mount: number };
export type Mounts = ReturnType<typeof createMounts>;

/**
 * The mounts of one open project. Only the current holder of an entry, at the live epoch, is live; opening a
 * replacement supersedes the old holder at once (before its cleanup runs). Tokens are compared by identity:
 * revoking a retired token leaves its replacement alone, and nothing ever restores an older token.
 * `at` is the epoch the attachment was rendered under (the Writer's key); a token rendered under an older epoch
 * than the live one is dead from the start.
 */
export function createMounts(epoch: () => number) {
  let counter = 0;
  const holders = new Map<string, MountToken>();
  const isLive = (t: MountToken) => holders.get(t.entryId) === t && t.epoch === epoch();
  return {
    open(projectId: string, entryId: string, at: number = epoch()): MountToken {
      const token = { projectId, entryId, epoch: at, mount: ++counter };
      holders.set(entryId, token);
      return token;
    },
    isLive,
    revoke(t: MountToken) {
      if (holders.get(t.entryId) === t) holders.delete(t.entryId);
    },
    revokeAll() {
      holders.clear();
    },
    holder(entryId: string): MountToken | null {
      const t = holders.get(entryId);
      return t && isLive(t) ? t : null;
    },
  };
}

/**
 * App's editor registration for one entry (`registerEditor`, SC-7 step 4). Without a token it is today's: the slot
 * takes what it is given. With one, a positive registration stores the token with the editor (the binding has already
 * checked it is the live holder), and a `null` clears the slot only when its token is the stored one: a retired
 * mount's late cleanup cannot blank its replacement. Returns whether the registration was taken.
 */
export function claimSlot<E>(
  slots: Record<string, E | null>,
  owners: Map<string, MountToken>,
  id: string,
  editor: E | null,
  token?: MountToken,
): boolean {
  if (token && !editor && owners.get(id) !== token) return false;
  slots[id] = editor;
  if (token && editor) owners.set(id, token);
  else owners.delete(id);
  return true;
}

/** What a section binding needs from the pane (built by `useSectionScroll` from App's values). */
export type BindDeps = {
  mounts: Mounts;
  bridge: WriterBridge;
  projectId: string;
  /** The epoch the pane's Writer was rendered under (its key), never the ref's later value. */
  mountEpoch: number;
  registerEditor: (id: string, editor: Editor | null, token: MountToken) => void;
  setPageStatus: (id: string, status: { current: number; total: number }) => void;
  onCaret: (id: string) => void;
};

/**
 * One attachment of `entry`'s body (SC-7 step 3): it opens a mount and binds the section writes, the editor
 * registration, the page status and focus to it. Every one of them does nothing once the mount is not live, except
 * the `null` registration, which `claimSlot` matches by identity (a slot's cleanup revokes before its body's
 * editor sends `null`).
 */
export function bindSection(deps: BindDeps, entry: Entry): SectionBinding {
  const { mounts, projectId, mountEpoch } = deps;
  const token = mounts.open(projectId, entry.id, mountEpoch);
  const isLive = () => mounts.isLive(token);
  const handlers = makeWriterHandlers(deps.bridge, { mountEpoch, projectId, entryId: entry.id, isLive, mount: token.mount });
  return {
    mount: token.mount,
    write: {
      onEdit: handlers.onEdit,
      onFootnoteTextChange: handlers.onFootnoteTextChange,
      onFootnoteDelete: handlers.onFootnoteDelete,
    },
    onEditorReady: (editor) => {
      if (editor && !isLive()) return;
      deps.registerEditor(entry.id, editor, token);
    },
    onPageStatus: (status) => {
      if (isLive()) deps.setPageStatus(entry.id, status);
    },
    revoke: () => mounts.revoke(token),
    isLive,
    onFocus: () => {
      if (isLive()) deps.onCaret(entry.id);
    },
  };
}
