import { type Partner, readPartner } from "./conversation/partners";

import { appLanguage, type Language } from "./i18n/languages";
import { astra, luna, type Reviewer } from "./records/call";

export type Preferences = {
  appLanguage: Language;
  theme: "system" | "light" | "dark";
  device: string | null;
  partner: Partner;
  reviewer: Reviewer;
  reviewVideo: boolean;
  liveCue: boolean;
  informed: boolean;
};

const defaults: Preferences = {
  appLanguage: "en",
  theme: "system",
  device: null,
  partner: readPartner(null),
  reviewer: astra,
  reviewVideo: true,
  liveCue: true,
  informed: false,
};

const key = "lisani.preferences.v1";

export function preferences(): Preferences {
  try {
    const settings = JSON.parse(localStorage.getItem(key) ?? "{}");
    const value = { ...defaults };
    value.appLanguage = appLanguage(settings.appLanguage);
    value.partner = readPartner(settings.partner);
    if (settings.reviewer === luna) value.reviewer = luna;
    value.reviewVideo = settings.reviewVideo !== false;
    value.liveCue = settings.liveCue !== false;
    value.informed = settings.informed === true;
    if (settings.theme === "light" || settings.theme === "dark") value.theme = settings.theme;
    if (typeof settings.device === "string") value.device = settings.device;
    return value;
  } catch {
    return { ...defaults };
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
