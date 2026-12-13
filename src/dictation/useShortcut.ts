import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { explain } from "../desktop";
import { mac } from "../platform";
import type { Preferences } from "../preferences";

type Change = (patch: Partial<Preferences>) => void;
type Shortcut = Preferences["shortcut"];
export function useShortcut(settings: Preferences, update: Change) {
  const [registered, register] = useState<Shortcut>("off");
  const [busy, wait] = useState(true);
  const [available, setAvailable] = useState<boolean>();
  const [error, report] = useState("");
  const [startup] = useState(() => ({
    key: settings.shortcut,
    hold: settings.hold,
    insert: mac && settings.insert,
    live: mac && settings.insert && settings.liveInsertion,
  }));
  useEffect(() => {
    let active = true;
    wait(true);
    invoke<boolean>("configure_shortcut", startup)
      .then((supported) => {
        if (!active) return;
        setAvailable(supported);
        if (supported) register(startup.key);
      })
      .catch(async (e) => {
        if (!active) return;
        report(explain(e));
        if (startup.key === "off") return;
        // A conflicting shortcut must not disable insertion from the menu.
        try {
          const supported = await invoke<boolean>("configure_shortcut", { ...startup, key: "off" });
          if (active) setAvailable(supported);
        } catch (fallback) {
          if (active) report(explain(fallback));
        }
      })
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
    };
  }, [startup]);
  async function set(
    key: Shortcut,
    hold: boolean,
    insert = settings.insert,
    liveInsertion = settings.liveInsertion,
  ) {
    if (busy) return;
    wait(true);
    try {
      const supported = await invoke<boolean>("configure_shortcut", {
        key,
        hold,
        insert: mac && insert,
        live: mac && insert && liveInsertion,
      });
      setAvailable(supported);
      if (supported || key === "off") {
        register(key);
        update({ shortcut: key, hold, insert, liveInsertion });
      }
      report("");
    } catch (e) {
      report(explain(e));
    } finally {
      wait(false);
    }
  }
  return { busy, error, set, available, key: registered };
}

export type DictationOptions = {
  settings: Preferences;
  update: Change;
  shortcut: ReturnType<typeof useShortcut>;
};
