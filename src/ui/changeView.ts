import { flushSync } from "react-dom";

export function changeView(update: () => void, after?: () => void) {
  function render() {
    flushSync(update);
    after?.();
  }
  if (
    !document.startViewTransition ||
    document.hidden ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    render();
    return;
  }
  const transition = document.startViewTransition(render);
  // A second navigation can cancel the animation without cancelling React's update.
  void transition.ready.catch((error: unknown) => {
    if (!(error instanceof DOMException && error.name === "AbortError")) throw error;
  });
  return transition.updateCallbackDone;
}
