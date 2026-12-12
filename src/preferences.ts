export type Preferences = {
  theme: "system" | "light" | "dark";
  device: string | null;
  adaptive: boolean;
  english: boolean;
  provider: boolean;
  narration: boolean;
  rate: number;
  friendly: boolean;
  challenge: boolean;
  history: boolean;
  largeText: boolean;
};

export const defaults: Preferences = {
  theme: "system",
  device: null,
  adaptive: true,
  english: true,
  provider: false,
  narration: false,
  rate: 1,
  friendly: false,
  challenge: false,
  history: true,
  largeText: false,
};

const key = "lisani.preferences.v1";

export function preferences(): Preferences {
  try {
    const settings = JSON.parse(localStorage.getItem(key) ?? "{}");
    const value = { ...defaults };
    for (const name of [
      "adaptive",
      "english",
      "provider",
      "narration",
      "friendly",
      "challenge",
      "history",
      "largeText",
    ] as const) {
      if (typeof settings[name] === "boolean") value[name] = settings[name];
    }
    if (settings.theme === "light" || settings.theme === "dark") value.theme = settings.theme;
    if (typeof settings.device === "string") value.device = settings.device;
    if ([0.8, 1, 1.2].includes(settings.rate)) value.rate = settings.rate;
    return value;
  } catch {
    return { ...defaults, history: false };
  }
}

export function savePreferences(settings: Preferences) {
  localStorage.setItem(key, JSON.stringify(settings));
}
