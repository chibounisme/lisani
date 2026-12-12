import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useEffectEvent } from "react";

export function useMenu(handle: (id: string) => void) {
  const act = useEffectEvent(handle);
  useEffect(() => {
    if (!isTauri()) return;
    let active = true;
    const registered = listen<string>("menu-command", ({ payload }) => {
      if (active) act(payload);
    });
    return () => {
      active = false;
      void registered.then((stop) => stop());
    };
  }, []);
}
