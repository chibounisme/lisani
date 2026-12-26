import type { Language } from "../i18n/messages";
import type { Preferences } from "../preferences";

export type Options = {
  settings: Preferences;
  update: (patch: Partial<Preferences>) => void;
};

export const openAI = {
  id: "openai",
  name: "OpenAI",
  model: "gpt-live-1.2",
  voices: [
    "marin",
    "gleam",
    "meridian",
    "yomna",
    "nader",
    "brise",
    "sillage",
    "luciernaga",
    "destello",
  ],
  keysPage: "openai",
} as const;

// Old labels are only used for saved reviews and usage.
export type Model = keyof typeof names;
export const names = {
  "gpt-live-1.2": "GPT-Live 1.2",
  "gpt-realtime-2.1-mini": "GPT-Realtime 2.1 mini",
  "gpt-realtime-2.1": "GPT-Realtime 2.1",
  "gpt-6-luna": "GPT-6 Luna",
};

export type Partner = {
  provider: typeof openAI.id | "off";
  openai: typeof openAI.model;
  openaiVoice: (typeof openAI.voices)[number];
};

function pick<T>(values: readonly [T, ...T[]], value: unknown): T {
  return values.find((option) => option === value) ?? values[0];
}

export function readPartner(data: unknown): Partner {
  const p = data && typeof data === "object" ? data : {};
  function field(name: keyof Partner) {
    return Object.hasOwn(p, name) ? Reflect.get(p, name) : undefined;
  }
  const saved = field("openai");
  const model = openAI.model;
  const enabled =
    field("provider") === openAI.id &&
    (saved === undefined ||
      saved === model ||
      saved === "gpt-realtime-2.1-mini" ||
      saved === "gpt-realtime-2.1");
  return {
    provider: enabled ? openAI.id : "off",
    openai: model,
    openaiVoice: pick(openAI.voices, field("openaiVoice")),
  };
}

export function setupFor(p: Partner, appLanguage: Language, revision?: number) {
  return {
    model: p.openai,
    live: true,
    voice: p.openaiVoice,
    revision,
    // The opening and private review use the UI language. Live replies follow the speaker.
    language: appLanguage === "ar" ? "Arabic" : "English",
    difficulty: "everyday",
    speed: 1,
  } as const;
}
