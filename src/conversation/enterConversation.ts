import { flushSync } from "react-dom";
import "../styles/transition.css";

export async function enterConversation(start: () => void) {
  if (
    !document.startViewTransition ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    start();
    return;
  }
  const transition = document.startViewTransition(() => flushSync(start));
  await transition.updateCallbackDone;
}
