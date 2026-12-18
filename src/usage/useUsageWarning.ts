import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect } from "react";
import { usage } from "../i18n/usage";
import { useNotice } from "../ui/Notices";

export function useUsageWarning() {
  const notify = useNotice();
  useEffect(() => {
    if (!isTauri()) return;
    let active = true;
    const stop = listen("usage-error", () => {
      if (active)
        notify({
          id: "usage",
          error: true,
          message: (language) => usage[language].saveError,
        });
    });
    return () => {
      active = false;
      void stop.then((unlisten) => unlisten());
    };
  }, [notify]);
}
