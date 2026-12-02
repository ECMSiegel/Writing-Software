import { useEffect, useRef, useState } from "react";
import { storage } from "../storage";
import { emptyLibrary, type LibraryState } from "./folders";
import { LibraryStore, PLACE_DUPLICATE_EVENT, type PlaceDuplicateDetail } from "./libraryStore";

/**
 * The Projects page's folders (FB4). Loads `library.json` (browser preview: `folio.preview.library`)
 * once; `update` applies a pure change from `folders.ts`, shows it and writes the whole file.
 *
 * Never writes over a file it could not read: until the first read succeeds `update` does nothing,
 * and if that read rejects (or the file is of an unknown version) it does nothing for the rest of the session (every project then shows at
 * the top level). `onError` receives "Folders could not be loaded." / "Folders could not be saved."
 * The queue itself lives in `LibraryStore` (libraryStore.ts) so it can be tested without React.
 */
export function useLibrary(onError?: (message: string) => void): {
  state: LibraryState;
  update(fn: (s: LibraryState) => LibraryState): void;
  /** True once the read succeeded; false while loading and after a failed read. */
  ready: boolean;
} {
  const [state, setState] = useState<LibraryState>(emptyLibrary);
  const [ready, setReady] = useState(false);
  const report = useRef(onError);
  report.current = onError;
  const store = useRef<LibraryStore | null>(null);
  if (!store.current)
    store.current = new LibraryStore(storage, {
      onState: (next) => setState(next),
      onError: (message) => report.current?.(message),
    });

  useEffect(() => {
    let live = true;
    const s = store.current!;
    s.load().then((ok) => {
      if (live && ok) setReady(true);
    });
    // The Duplicate action asks the open page to place the copy through this same write queue.
    const place = (event: Event) => s.handlePlaceDuplicate((event as CustomEvent<PlaceDuplicateDetail>).detail);
    window.addEventListener(PLACE_DUPLICATE_EVENT, place);
    return () => {
      live = false;
      window.removeEventListener(PLACE_DUPLICATE_EVENT, place);
    };
  }, []);

  return { state, update: (fn) => store.current!.update(fn), ready };
}
