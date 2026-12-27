import { childFolders, folderPath, type LibraryFolder, type LibraryState } from "./folders";
import "../components/drag-reorder.css";
import "./folders.css";

const byName = (a: LibraryFolder, b: LibraryFolder) => a.name.localeCompare(b.name);

/** "Move to folder…" rows: Top level, then every folder by path in tree order. Moving a
 *  folder leaves out itself and its descendants. Labels are unique (menu rows key on them). */
export function folderDestinations(
  state: LibraryState,
  moving?: string,
): { id: string | null; label: string }[] {
  const out: { id: string | null; label: string }[] = [{ id: null, label: "Top level" }];
  const used = new Set(["Top level"]);
  const walk = (parent: string | null) => {
    for (const f of childFolders(state, parent).slice().sort(byName)) {
      if (f.id === moving) continue;
      let label = folderPath(state, f.id);
      for (let n = 2; used.has(label); n++) label = `${folderPath(state, f.id)} (${n})`;
      used.add(label);
      out.push({ id: f.id, label });
      walk(f.id);
    }
  };
  walk(null);
  return out;
}

/** The name field for a new or renamed folder. */
export { NameInput as FolderNameInput } from "../components/NameInput";
