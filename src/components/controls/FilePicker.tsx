import { useEffect, useRef, type ReactNode, type RefObject } from "react";

/** What an iPad's Files picker knows by name. Any other ending is greyed out there once a list also holds one of these. */
const KNOWN_TO_IPADOS = /^(\.(json|pdf|txt|html?|docx|zip|xml|png|jpe?g|ttf|otf)|[\w-]+\/[\w.+-]+)$/;
/** On a touch screen a list with such an ending is left off: what is picked is checked when it is read. */
export const accepted = (accept: string | undefined, touch: boolean): string | undefined =>
  touch && !accept?.split(",").every((one) => KNOWN_TO_IPADOS.test(one.trim())) ? undefined : accept;

/**
 * The app's one file picker. It draws only a hidden file input; the caller draws the button and
 * calls `open()`. The input is emptied after every pick so the same file can be chosen twice,
 * and `onFiles` is not called when the chooser is cancelled.
 */
export function FilePicker({ label, accept, multiple, directory, onFiles, onNone, children, id, inputRef }: {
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
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const own = useRef<HTMLInputElement | null>(null);
  const ref = inputRef ?? own;
  const none = useRef(onNone);
  none.current = onNone;
  useEffect(() => {
    // By hand: React passes `cancel` on for a dialog, not for an input.
    const input = ref.current!;
    const cancelled = () => none.current?.();
    input.addEventListener("cancel", cancelled);
    return () => input.removeEventListener("cancel", cancelled);
  }, []);
  return (
    <>
      {children(() => ref.current?.click())}
      <input
        ref={ref}
        id={id}
        type="file"
        hidden
        tabIndex={-1}
        accept={accepted(accept, typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches)}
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
