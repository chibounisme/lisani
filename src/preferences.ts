import { type Partner, readPartner } from "./conversation/partners";

import { appLanguage, type Language } from "./i18n/messages";

export type Preferences = {
  appLanguage: Language;
  theme: "system" | "light" | "dark";
  device: string | null;
  captions: boolean;
  partner: Partner;
  voice: string | null;
  history: boolean;
};

export const defaults: Preferences = {
  appLanguage: "en",
  theme: "system",
  device: null,
  captions: true,
  partner: readPartner(null),
  voice: null,
  history: true,
};

const key = "lisani.preferences.v1";

export function preferences(): Preferences {
  try {
    const settings = JSON.parse(localStorage.getItem(key) ?? "{}");
    const value = { ...defaults };
    for (const name of ["captions", "history"] as const) {
      if (typeof settings[name] === "boolean") value[name] = settings[name];
    }
    if (settings.english === false) value.captions = false;
    value.appLanguage = appLanguage(settings.appLanguage);
    value.partner = readPartner(settings.partner);
    if (settings.theme === "light" || settings.theme === "dark") value.theme = settings.theme;
    if (typeof settings.device === "string") value.device = settings.device;
    if (typeof settings.voice === "string" && settings.voice) value.voice = settings.voice;
    return value;
  } catch {
    return { ...defaults, history: false };
  }
}

export function savePreferences(settings: Preferences) {
  localStorage.setItem(key, JSON.stringify(settings));
}

export function watchLanguage(change: (language: Language) => void) {
  function sync(event: StorageEvent) {
    if (event.key === key || event.key === null) change(preferences().appLanguage);
  }
  window.addEventListener("storage", sync);
  return () => window.removeEventListener("storage", sync);
}
