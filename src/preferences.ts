import { type Partner, readPartner } from "./conversation/partners";

export type Preferences = {
  firstRun: boolean;
  theme: "system" | "light" | "dark";
  device: string | null;
  english: boolean;
  captions: boolean;
  provider: boolean;
  partner: Partner;
  voice: string | null;
  history: boolean;
  largeText: boolean;
  waves: boolean;
};

export const defaults: Preferences = {
  firstRun: true,
  theme: "system",
  device: null,
  english: true,
  captions: true,
  provider: false,
  partner: readPartner(null),
  voice: null,
  history: true,
  largeText: false,
  waves: true,
};

const key = "lisani.preferences.v1";

export function preferences(): Preferences {
  try {
    const stored = localStorage.getItem(key);
    const settings = JSON.parse(stored ?? "{}");
    const value = { ...defaults };
    value.firstRun = stored === null || settings.firstRun === true;
    for (const name of [
      "english",
      "captions",
      "provider",
      "history",
      "largeText",
      "waves",
    ] as const) {
      if (typeof settings[name] === "boolean") value[name] = settings[name];
    }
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
