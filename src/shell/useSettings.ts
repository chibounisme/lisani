import { setTheme } from "@tauri-apps/api/app";
import { isTauri } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { type Preferences, preferences, savePreferences } from "../preferences";
import { useAppearance } from "../ui/useAppearance";

export function useSettings() {
  const [settings, setSettings] = useState(preferences);
  const [warning, showWarning] = useState("");

  useAppearance(settings);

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
  function update(patch: Partial<Preferences>) {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setSettings(next);
    try {
      savePreferences(next);
      showWarning("");
    } catch {
      showWarning("Couldn’t save your preferences. Changes apply until you quit.");
    }
  }
  return { settings, update, warning, showWarning };
}
