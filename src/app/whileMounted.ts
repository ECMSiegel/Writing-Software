/** For an effect that subscribes to an event: the cleanup that unsubscribes, also when the component left before the subscription was ready. */
export function whileMounted(subscription: Promise<() => void>) {
  let cancelled = false;
  let stop: (() => void) | undefined;
  void subscription.then((unlisten) => {
    if (cancelled) unlisten();
    else stop = unlisten;
  });
  return () => {
    cancelled = true;
    stop?.();
  };
}
