import { expect, test } from "vitest";
import { readPartner, setupFor } from "./partners";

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
    expect(partner).toEqual({ ...saved, provider: "off" });
  }
});

test("an unsupported model cannot silently switch a transcript session to audio", () => {
  for (const openai of ["openai/gpt-6-luna", "google/gemini-3.1-flash-lite", "gemini-4-live"]) {
    expect(readPartner({ provider: "openai", openai }).provider).toBe("off");
  }
});

test("Luna uses English text and leaves the speaker's Realtime voice settings intact", () => {
  const partner = readPartner({
    provider: "openai",
    openai: "gpt-6-luna",
    openaiVoice: "cedar",
    language: "French",
  });
  expect(partner.provider).toBe("openai");
  expect(setupFor(partner, 3)).toEqual({
    model: "gpt-6-luna",
    voice: "system",
    language: "English",
    speed: 1,
    difficulty: "everyday",
    revision: 3,
  });
  for (const openai of ["gpt-realtime-2.1", "gpt-realtime-2.1-mini"] as const) {
    expect(setupFor({ ...partner, openai }, 3)).toMatchObject({
      model: openai,
      voice: "cedar",
      language: "French",
    });
  }
});
