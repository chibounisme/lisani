import { type Partner, readPartner } from "./conversation/partners";

export type Preferences = {
  shortcut: "off" | "space" | "letter";
  hold: boolean;
  dictation: boolean;
  write: "live" | "final" | "copy";
  reviewDictation: boolean;
  theme: "system" | "light" | "dark";
  device: string | null;
  adaptive: boolean;
  english: boolean;
  captions: boolean;
  provider: boolean;
  rememberKey: boolean;
  rememberGemini: boolean;
  rememberOpenrouter: boolean;
  partner: Partner;
  narration: boolean;
  voice: string | null;
  rate: number;
  friendly: boolean;
  challenge: boolean;
  history: boolean;
  largeText: boolean;
};

export const defaults: Preferences = {
  shortcut: "letter",
  hold: false,
  dictation: false,
  write: "live",
  reviewDictation: false,
  theme: "system",
  device: null,
  adaptive: true,
  english: true,
  captions: true,
  provider: false,
  rememberKey: false,
  rememberGemini: false,
  rememberOpenrouter: false,
  partner: readPartner(null),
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
    const bound = settings.shortcut === "space" || settings.shortcut === "letter";
    if (typeof settings.dictation === "boolean") {
      value.dictation = settings.dictation;
      if (settings.write === "final" || settings.write === "copy" || settings.write === "live")
        value.write = settings.write;
      if (settings.shortcut === "off") value.shortcut = "off";
    } else if (settings.insert === true || bound) {
      // Older installs may have approved just a shortcut or insertion on Stop.
      value.dictation = true;
      if (!bound) value.shortcut = "off";
      value.write =
        settings.insert === true ? (settings.liveInsertion === true ? "live" : "final") : "copy";
    }
    for (const name of [
      "hold",
      "reviewDictation",
      "adaptive",
      "english",
      "captions",
      "provider",
      "rememberKey",
      "rememberGemini",
      "rememberOpenrouter",
      "narration",
      "friendly",
      "challenge",
      "history",
      "largeText",
    ] as const) {
      if (typeof settings[name] === "boolean") value[name] = settings[name];
    }
    value.partner = readPartner(settings.partner);
    if (bound) value.shortcut = settings.shortcut;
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
