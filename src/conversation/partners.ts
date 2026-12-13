import type { Preferences } from "../preferences";

export const providers = {
  openai: "OpenAI",
  local: "On this device",
  gemini: "Google Gemini",
  openrouter: "OpenRouter",
};
export type Provider = keyof typeof providers;
export type Hosted = Exclude<Provider, "local">;
export type Options = {
  settings: Preferences;
  update: (patch: Partial<Preferences>) => void;
};

const openai = ["gpt-realtime-2.1-mini", "gpt-realtime-2.1", "gpt-6-luna"] as const;
const local = ["lfm3-audio-2b", "qwen3:4b-instruct", "qwen2.5:1.5b"] as const;
const openrouter = ["openai/gpt-6-luna", "google/gemini-3.1-flash-lite"] as const;
export const models = { openai, local, gemini: ["gemini-4-live"], openrouter } as const;
export type Model = (typeof models)[Provider][number];

export const names: Record<Model, string> = {
  "gpt-realtime-2.1-mini": "GPT-Realtime 2.1 mini",
  "gpt-realtime-2.1": "GPT-Realtime 2.1",
  "gpt-6-luna": "GPT-6 Luna · Text",
  "lfm3-audio-2b": "LFM3 Audio 2B",
  "qwen3:4b-instruct": "Qwen3 4B Instruct · Ollama",
  "qwen2.5:1.5b": "Qwen2.5 1.5B · Ollama",
  "gemini-4-live": "Gemini 4 Live",
  "openai/gpt-6-luna": "GPT-6 Luna · OpenAI",
  "google/gemini-3.1-flash-lite": "Gemini 3.1 Flash Lite · Google Vertex AI",
};

export const voices = {
  openai: ["marin", "cedar", "alloy", "coral", "sage", "shimmer", "verse"],
  gemini: ["Kore", "Puck", "Aoede", "Charon"],
} as const;
export const speakers = ["system", "pocket", "kokoro"] as const;
export const languages = ["English", "Arabic", "French", "Spanish"] as const;
export const levels = ["gentle", "everyday", "challenging"] as const;
export const modes = ["manual", "natural", "hold"] as const;
const patience = [6, 3, 10] as const;
const speed = [1, 0.8, 1.2] as const;

export type Partner = {
  provider: Provider | "off";
  openai: (typeof openai)[number];
  local: (typeof local)[number];
  openrouter: (typeof openrouter)[number];
  openaiVoice: (typeof voices.openai)[number];
  geminiVoice: (typeof voices.gemini)[number];
  speaker: (typeof speakers)[number];
  language: (typeof languages)[number];
  speed: (typeof speed)[number];
  difficulty: (typeof levels)[number];
  mode: (typeof modes)[number];
  patience: (typeof patience)[number];
  review: boolean;
};

function pick<T>(values: readonly [T, ...T[]], value: unknown): T {
  return values.find((option) => option === value) ?? values[0];
}

export function readPartner(data: unknown): Partner {
  const p = data && typeof data === "object" ? data : {};
  function field(name: keyof Partner) {
    return Object.hasOwn(p, name) ? Reflect.get(p, name) : undefined;
  }
  return {
    provider: pick(["off", "openai", "local", "gemini", "openrouter"] as const, field("provider")),
    openai: pick(openai, field("openai")),
    local: pick(local, field("local")),
    openrouter: pick(openrouter, field("openrouter")),
    openaiVoice: pick(voices.openai, field("openaiVoice")),
    geminiVoice: pick(voices.gemini, field("geminiVoice")),
    speaker: pick(speakers, field("speaker")),
    language: pick(languages, field("language")),
    speed: pick(speed, field("speed")),
    difficulty: pick(["everyday", "gentle", "challenging"] as const, field("difficulty")),
    mode: pick(modes, field("mode")),
    patience: pick(patience, field("patience")),
    review: field("review") !== false,
  };
}

export function modelFor(p: Partner, provider: Provider): Model {
  return provider === "gemini" ? "gemini-4-live" : p[provider];
}

export function usesText(model: Model) {
  return model === "gpt-6-luna" || model.includes("/") || model.startsWith("qwen");
}

export function setupFor(p: Partner, provider: Provider, revision?: number) {
  const model = modelFor(p, provider);
  const text = usesText(model);
  return {
    model,
    voice: text
      ? p.speaker
      : provider === "local"
        ? "default"
        : provider === "gemini"
          ? p.geminiVoice
          : p.openaiVoice,
    revision: provider === "local" ? undefined : revision,
    language: text || provider === "local" ? "English" : p.language,
    difficulty: p.difficulty,
    speed: text && p.speaker === "pocket" ? 1 : p.speed,
  };
}

export function sharing(model: Model) {
  switch (model) {
    case "lfm3-audio-2b":
      return "Speech and replies stay on this device. English only.";
    case "qwen3:4b-instruct":
    case "qwen2.5:1.5b":
      return "Ollama uses your scene, approved words and recent dialogue on this device. Audio stays here.";
    case "gpt-6-luna":
      return "OpenAI receives your scene, approved words and recent dialogue. Audio stays on this device.";
    case "openai/gpt-6-luna":
      return "OpenRouter and OpenAI receive your scene, approved words and recent dialogue. Audio stays on this device.";
    case "google/gemini-3.1-flash-lite":
      return "OpenRouter and Google Vertex AI receive your scene, approved words and recent dialogue. Audio stays on this device.";
    case "gemini-4-live":
      return "Google receives your scene and each submitted recording or typed reply.";
    default:
      return "OpenAI receives your scene and each submitted recording or typed reply.";
  }
}
