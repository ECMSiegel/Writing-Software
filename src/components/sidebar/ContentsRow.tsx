import { rowById } from "./types";

/** H2: "Contents", above the headers while the text has headings. Looks like the Bibliography row (K16 ruling 9). */
export function ContentsRow({ count, active, onOpen }: { count: number; active: boolean; onOpen: () => void }) {
  if (!count) return null;
  const { icon, label } = rowById.get("contents")!;
  const Icon = icon!;
  return (
    <div className="entry-row sidebar-entry">
      <button type="button" className="entry-main row" aria-current={active ? "page" : undefined} onClick={onOpen}>
        <Icon size={16} />
        <span className="row-label">{label}</span>
      </button>
    </div>
  );
}
