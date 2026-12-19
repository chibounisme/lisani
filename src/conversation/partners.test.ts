import { expect, test } from "vitest";
import { readPartner, setupFor } from "./partners";

test("missing and invalid choices keep the normal voice and manual turn defaults", () => {
  for (const saved of [undefined, { speed: 2, difficulty: "fast", mode: "auto", patience: 0 }]) {
    expect(readPartner(saved)).toMatchObject({
      speed: 1,
      difficulty: "everyday",
      mode: "manual",
      patience: 6,
    });
  }
});

test("old selections turn off without losing the speaker’s OpenAI or practice settings", () => {
  const saved = {
    openai: "gpt-6-luna",
    openaiVoice: "cedar",
    language: "French",
    speed: 0.8,
    difficulty: "challenging",
    mode: "natural",
    patience: 10,
    review: false,
  };
  for (const provider of ["gemini", "openrouter"]) {
    const partner = readPartner({
      ...saved,
      provider,
      geminiVoice: "Kore",
      openrouter: "openai/gpt-6-luna",
    });
    expect(partner).toEqual({
      ...saved,
      provider: "off",
      openai: "gpt-live-1.2",
      openaiVoice: "marin",
    });
  }
});

test("an unsupported model cannot silently switch a transcript session to audio", () => {
  for (const openai of ["openai/gpt-6-luna", "google/gemini-3.1-flash-lite", "gemini-4-live"]) {
    expect(readPartner({ provider: "openai", openai }).provider).toBe("off");
  }
});

test("migrating text users requires a new opt in and all setups use Live", () => {
  const partner = readPartner({
    provider: "openai",
    openai: "gpt-6-luna",
    openaiVoice: "cedar",
    language: "French",
  });
  expect(partner.provider).toBe("off");
  expect(setupFor(partner, 3)).toEqual({
    model: "gpt-live-1.2",
    voice: "marin",
    language: "French",
    speed: 1,
    difficulty: "everyday",
    revision: 3,
  });
  for (const openai of ["gpt-realtime-2.1", "gpt-realtime-2.1-mini"] as const) {
    expect(setupFor(readPartner({ ...partner, openai }), 3)).toMatchObject({
      model: "gpt-live-1.2",
      voice: "marin",
      language: "French",
    });
  }
});
