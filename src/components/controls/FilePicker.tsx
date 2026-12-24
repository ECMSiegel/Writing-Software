import { useEffect, useRef, type ReactNode, type Ref } from "react";

/**
 * The app's one file picker. It draws only a hidden file input; the caller draws the button and
 * calls `open()`. The input is emptied after every pick so the same file can be chosen twice,
 * and `onFiles` is not called when the chooser is cancelled.
 */
export function FilePicker({ label, accept, multiple, directory, onFiles, onNone, children, id, className, inputRef }: {
  label: string;
  accept?: string;
  multiple?: boolean;
  /** Pick a whole folder: every file in it is handed over. */
  directory?: boolean;
  onFiles: (files: File[]) => void;
  /** The chooser closed with nothing to hand over: cancelled, or an empty folder. */
  onNone?: () => void;
  children: (open: () => void) => ReactNode;
  id?: string;
  className?: string;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const own = useRef<HTMLInputElement | null>(null);
  const setRef = (el: HTMLInputElement | null) => {
    own.current = el;
    if (typeof inputRef === "function") inputRef(el);
    else if (inputRef) (inputRef as { current: HTMLInputElement | null }).current = el;
  };
  const none = useRef(onNone);
  none.current = onNone;
  useEffect(() => {
    // By hand: React passes `cancel` on for a dialog, not for an input.
    const input = own.current!;
    const cancelled = () => none.current?.();
    input.addEventListener("cancel", cancelled);
    return () => input.removeEventListener("cancel", cancelled);
  }, []);
  return (
    <>
      {children(() => own.current?.click())}
      <input
        ref={setRef}
        id={id}
        className={className}
        type="file"
        hidden
        tabIndex={-1}
        accept={accept}
        multiple={multiple}
        // Not in React's attribute types.
        {...(directory ? { webkitdirectory: "" } : {})}
        aria-label={label}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length > 0) onFiles(files);
          else onNone?.();
        }}
      />
    </>
  );
}
