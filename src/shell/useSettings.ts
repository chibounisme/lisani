import { setTheme } from "@tauri-apps/api/app";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { shell } from "../i18n/shell";
import { cancelReviewsUsing } from "../insights/review/run";
import { type Preferences, preferences, savePreferences, watchLanguage } from "../preferences";
import { luna } from "../records/call";
import { messages as review } from "../replay/analysis/messages";
import { useNotice } from "../ui/Notices";
import { useAppearance } from "../ui/useAppearance";

export function useSettings() {
  const [settings, setSettings] = useState(preferences);
  const notify = useNotice();

  const latest = useRef(settings);
  useAppearance(settings.theme);

  useEffect(
    () =>
      watchLanguage((appLanguage) => {
        if (latest.current.appLanguage === appLanguage) return;
        latest.current = { ...latest.current, appLanguage };
        setSettings(latest.current);
      }),
    [],
  );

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
            message: (language) => shell[language].themeError,
          });
      },
    );
    return () => {
      current = false;
    };
  }, [settings.theme, notify]);

  useEffect(() => {
    if (!isTauri()) return;
    let current = true;
    invoke("set_app_language", { language: settings.appLanguage }).then(
      () => {
        if (current) notify({ id: "language", message: "" });
      },
      () => {
        if (current)
          notify({
            id: "language",
            error: true,
            message: (language) => shell[language].menusError,
          });
      },
    );
    return () => {
      current = false;
    };
  }, [settings.appLanguage, notify]);

  function save() {
    try {
      savePreferences(latest.current);
      notify({ id: "preferences", message: "" });
    } catch {
      notify({
        id: "preferences",
        error: true,
        message: (language) => shell[language].saveError,
        action: { retrySave: save },
      });
    }
  }
  function update(patch: Partial<Preferences>) {
    const stopped =
      (patch.partner?.provider === "off" && cancelReviewsUsing("provider")) ||
      (patch.reviewer === luna && cancelReviewsUsing("audio")) ||
      (patch.reviewVideo === false && cancelReviewsUsing("video"));
    if (stopped) notify({ id: "review-stopped", message: (l) => review[l].canceled });
    latest.current = { ...latest.current, ...patch };
    setSettings(latest.current);
    save();
  }
  return { settings, update };
}
