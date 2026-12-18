import { setTheme } from "@tauri-apps/api/app";
import { isTauri } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { type Preferences, preferences, savePreferences } from "../preferences";
import { useAppearance } from "../ui/useAppearance";

export function useSettings() {
  const [settings, setSettings] = useState(preferences);
  const [warning, showWarning] = useState("");
  const [unsaved, setUnsaved] = useState(false);

  useAppearance(settings.theme);

  useEffect(() => {
    if (!isTauri()) return;
    let current = true;
    setTheme(settings.theme === "system" ? null : settings.theme).catch(() => {
      if (current) showWarning("The window controls couldn’t switch themes.");
    });
    return () => {
      current = false;
    };
  }, [settings.theme]);

  const latest = useRef(settings);
  function save() {
    try {
      savePreferences(latest.current);
      setUnsaved(false);
    } catch {
      setUnsaved(true);
    }
  }
  function update(patch: Partial<Preferences>) {
    latest.current = { ...latest.current, ...patch };
    setSettings(latest.current);
    save();
  }
  return {
    settings,
    update,
    warning: unsaved ? "Couldn’t save your preferences. Changes apply until you quit." : warning,
    showWarning,
    retrySave: unsaved ? save : undefined,
  };
}
