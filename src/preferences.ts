export type Preferences = {
  shortcut: "off" | "space" | "letter";
  hold: boolean;
  insert: boolean;
  liveInsertion: boolean;
  reviewDictation: boolean;
  theme: "system" | "light" | "dark";
  device: string | null;
  adaptive: boolean;
  english: boolean;
  captions: boolean;
  provider: boolean;
  rememberKey: boolean;
  narration: boolean;
  voice: string | null;
  rate: number;
  friendly: boolean;
  challenge: boolean;
  history: boolean;
  largeText: boolean;
};

export const defaults: Preferences = {
  shortcut: "off",
  hold: false,
  insert: false,
  liveInsertion: true,
  reviewDictation: false,
  theme: "system",
  device: null,
  adaptive: true,
  english: true,
  captions: true,
  provider: false,
  rememberKey: false,
  narration: false,
  voice: null,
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
    // Existing permission only covered writing after Stop.
    if (settings.insert === true) value.liveInsertion = false;
    for (const name of [
      "hold",
      "insert",
      "liveInsertion",
      "reviewDictation",
      "adaptive",
      "english",
      "captions",
      "provider",
      "rememberKey",
      "narration",
      "friendly",
      "challenge",
      "history",
      "largeText",
    ] as const) {
      if (typeof settings[name] === "boolean") value[name] = settings[name];
    }
    if (settings.shortcut === "space" || settings.shortcut === "letter")
      value.shortcut = settings.shortcut;
    if (settings.theme === "light" || settings.theme === "dark") value.theme = settings.theme;
    if (typeof settings.device === "string") value.device = settings.device;
    if (typeof settings.voice === "string" && settings.voice) value.voice = settings.voice;
    if ([0.8, 1, 1.2].includes(settings.rate)) value.rate = settings.rate;
    return value;
  } catch {
    return { ...defaults, history: false };
  }
}

export function savePreferences(settings: Preferences) {
  localStorage.setItem(key, JSON.stringify(settings));
}
