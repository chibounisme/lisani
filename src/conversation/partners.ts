import type { Preferences } from "../preferences";
import { modes, type TurnTaking, waits } from "../ui/turn";

export type Options = {
  settings: Preferences;
  update: (patch: Partial<Preferences>) => void;
};

export const models = ["gpt-live-1.2"] as const;
// Old labels are only used for saved reviews and usage.
export type Model = keyof typeof names;
export const names = {
  "gpt-live-1.2": "GPT-Live 1.2",
  "gpt-realtime-2.1-mini": "GPT-Realtime 2.1 mini",
  "gpt-realtime-2.1": "GPT-Realtime 2.1",
  "gpt-6-luna": "GPT-6 Luna",
};

export const voices = [
  "marin",
  "gleam",
  "meridian",
  "yomna",
  "nader",
  "brise",
  "sillage",
  "luciernaga",
  "destello",
] as const;
export const languages = ["English", "Arabic", "French", "Spanish"] as const;
export const levels = ["gentle", "everyday", "challenging"] as const;
export const speeds = [0.8, 1, 1.2] as const;

export type Partner = TurnTaking & {
  provider: "openai" | "off";
  openai: (typeof models)[number];
  openaiVoice: (typeof voices)[number];
  language: (typeof languages)[number];
  speed: (typeof speeds)[number];
  difficulty: (typeof levels)[number];
  review: boolean;
};

function pick<T>(
  values: readonly [T, ...T[]],
  value: unknown,
  fallback: NoInfer<T> = values[0],
): T {
  return values.find((option) => option === value) ?? fallback;
}

export function readPartner(data: unknown): Partner {
  const p = data && typeof data === "object" ? data : {};
  function field(name: keyof Partner) {
    return Object.hasOwn(p, name) ? Reflect.get(p, name) : undefined;
  }
  const saved = field("openai");
  const model = pick(models, saved);
  const enabled =
    field("provider") === "openai" &&
    (saved === undefined ||
      saved === model ||
      saved === "gpt-realtime-2.1-mini" ||
      saved === "gpt-realtime-2.1");
  return {
    provider: enabled ? "openai" : "off",
    openai: model,
    openaiVoice: pick(voices, field("openaiVoice")),
    language: pick(languages, field("language")),
    speed: pick(speeds, field("speed"), 1),
    difficulty: pick(levels, field("difficulty"), "everyday"),
    mode: pick(modes, field("mode")),
    patience: pick(waits, field("patience"), 6),
    review: field("review") !== false,
  };
}

export function setupFor(p: Partner, revision?: number) {
  return {
    model: models[0],
    voice: p.openaiVoice,
    revision,
    language: p.language,
    difficulty: p.difficulty,
    speed: p.speed,
  };
}
