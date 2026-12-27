import { useLayoutEffect, useRef } from "react";
import { renameKeys } from "./boxKeys";

/** A name field: focused and selected; Enter or blur saves, Escape cancels (`null`). `viaKey` says whether a key, not a
 *  blur, finished it. `className` and `label` are the folder row's unless given. */
export function NameInput({
  initial,
  onDone,
  className = "folder-name-input row row-label",
  label = "Folder name",
}: {
  initial: string;
  onDone: (name: string | null, viaKey: boolean) => void;
  className?: string;
  label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useLayoutEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  const finish = (name: string | null, viaKey: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone(name, viaKey);
  };
  return (
    <input
      ref={input}
      type="text"
      className={className}
      aria-label={label}
      defaultValue={initial}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => renameKeys(() => finish(e.currentTarget.value, true), () => finish(null, true))(e)}
      onBlur={(e) => finish(e.currentTarget.value, false)}
    />
  );
}
