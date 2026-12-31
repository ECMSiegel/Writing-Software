/** The store as the interface reads it. Its code is not part of the first screen: it comes right after. */
import { useSyncExternalStore } from "react";

type Store = (typeof import("./driveStore"))["driveStore"];
let store: Store | undefined;
let loading: Promise<Store> | undefined;

function subscribe(tell: () => void): () => void {
  if (store) return store.subscribe(tell);
  let left = false;
  let off = () => {};
  loading ??= import("./driveStore").then((m) => (store = m.driveStore));
  void loading.then((loaded) => {
    if (left) return;
    off = loaded.subscribe(tell);
    tell();
  }, () => {});
  return () => {
    left = true;
    off();
  };
}
const snapshot = () => store?.snapshot() ?? null;

/** Null until the store's code has come. */
export function useDrive() {
  const state = useSyncExternalStore(subscribe, snapshot);
  return state && { state, store: store! };
}
