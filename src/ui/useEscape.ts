import { useEffectEvent, useLayoutEffect } from "react";

export function useEscape(active: boolean, cancel: () => void) {
  const dismiss = useEffectEvent(cancel);
  useLayoutEffect(() => {
    if (!active) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing || event.defaultPrevented) return;
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      if (!event.repeat) dismiss();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);
}
