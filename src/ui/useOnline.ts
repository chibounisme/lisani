import { useSyncExternalStore } from "react";

function subscribe(refresh: () => void) {
  window.addEventListener("online", refresh);
  window.addEventListener("offline", refresh);
  return () => {
    window.removeEventListener("online", refresh);
    window.removeEventListener("offline", refresh);
  };
}

const read = () => navigator.onLine !== false;

export function useOnline() {
  return useSyncExternalStore(subscribe, read, () => true);
}
