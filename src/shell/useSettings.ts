import { setTheme } from "@tauri-apps/api/app";
import { isTauri } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { type Preferences, preferences, savePreferences } from "../preferences";
import { useNotice } from "../ui/Notices";
import { useAppearance } from "../ui/useAppearance";

export function useSettings() {
  const [settings, setSettings] = useState(preferences);
  const notify = useNotice();

  useAppearance(settings.theme);

  useEffect(() => {
    if (!isTauri()) return;
    let current = true;
    setTheme(settings.theme === "system" ? null : settings.theme).then(
      () => {
        if (current) notify({ id: "theme", message: "" });
      },
      () => {
        if (current)
          notify({
            id: "theme",
            error: true,
            message: "The window controls couldn’t switch themes.",
          });
      },
    );
    return () => {
      current = false;
    };
  }, [settings.theme, notify]);

  const latest = useRef(settings);
  function save() {
    try {
      savePreferences(latest.current);
      notify({ id: "preferences", message: "" });
    } catch {
      notify({
        id: "preferences",
        error: true,
        message: "Couldn’t save your preferences. Changes apply until you quit.",
        action: { label: "Retry save", run: save },
      });
    }
  }
  function update(patch: Partial<Preferences>) {
    latest.current = { ...latest.current, ...patch };
    setSettings(latest.current);
    save();
  }
  return { settings, update };
}
