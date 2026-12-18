import type { Preferences } from "../preferences";

export type Options = {
  settings: Preferences;
  update: (patch: Partial<Preferences>) => void;
};

export const models = ["gpt-realtime-2.1-mini", "gpt-realtime-2.1", "gpt-6-luna"] as const;
export type Model = (typeof models)[number];
export const names: Record<Model, string> = {
  "gpt-realtime-2.1-mini": "GPT-Realtime 2.1 mini",
  "gpt-realtime-2.1": "GPT-Realtime 2.1",
  "gpt-6-luna": "GPT-6 Luna",
};

export const voices = ["marin", "cedar", "alloy", "coral", "sage", "shimmer", "verse"] as const;
export const languages = ["English", "Arabic", "French", "Spanish"] as const;
export const levels = ["gentle", "everyday", "challenging"] as const;
export const modes = ["manual", "natural", "hold"] as const;
const patience = [6, 3, 10] as const;
const speed = [1, 0.8, 1.2] as const;

export type Partner = {
  provider: "openai" | "off";
  openai: Model;
  openaiVoice: (typeof voices)[number];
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
  const saved = field("openai");
  const model = pick(models, saved);
  const enabled = field("provider") === "openai" && (saved === undefined || saved === model);
  return {
    provider: enabled ? "openai" : "off",
    openai: model,
    openaiVoice: pick(voices, field("openaiVoice")),
    language: pick(languages, field("language")),
    speed: pick(speed, field("speed")),
    difficulty: pick(["everyday", "gentle", "challenging"] as const, field("difficulty")),
    mode: pick(modes, field("mode")),
    patience: pick(patience, field("patience")),
    review: field("review") !== false,
  };
}

export function usesTranscript(model: Model) {
  return model === "gpt-6-luna";
}

export function setupFor(p: Partner, revision?: number) {
  const transcript = usesTranscript(p.openai);
  return {
    model: p.openai,
    voice: transcript ? "system" : p.openaiVoice,
    revision,
    language: transcript ? "English" : p.language,
    difficulty: p.difficulty,
    speed: p.speed,
  };
}
