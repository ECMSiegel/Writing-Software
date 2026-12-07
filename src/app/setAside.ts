// A project that is being moved to the Trash is not "closed": its folder is about to be handed
// to the Mac's Trash, so the backup a closing tab would try can only fail and would replace the
// "Moved to Trash" notice (and its Undo) with an error. The Trash path marks the id; the backup
// timer takes the mark once and skips that one close.
const marked = new Set<string>();

export function markSetAside(id: string): void {
  marked.add(id);
}

export function takeSetAside(id: string): boolean {
  return marked.delete(id);
}
