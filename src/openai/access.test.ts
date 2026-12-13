import { invoke } from "@tauri-apps/api/core";
import { expect, test, vi } from "vitest";
import { editKey, keyFailure } from "./Access";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

test("key operations pass only the provider, action, revision and confirmation", async () => {
  for (const provider of ["openai", "gemini", "openrouter"] as const) {
    vi.mocked(invoke).mockClear();
    for (const action of ["add", "replace", "restore", "remove"] as const) {
      await editKey(provider, action, 4);
    }
    expect(vi.mocked(invoke).mock.calls).toEqual([
      ["set_provider_key", { provider, action: "add", revision: 4 }],
      ["set_provider_key", { provider, action: "replace", revision: 4 }],
      ["set_provider_key", { provider, action: "restore", revision: 4 }],
      ["remove_provider_key", { provider, revision: 4, confirmed: true }],
    ]);
  }
});

test("no provider can echo a credential through a key error", () => {
  for (const key of [
    "sk-fiction",
    "sk-or-v1-fiction",
    "AQ.fiction",
    "AIzafiction",
    "Bearer fiction",
  ]) {
    expect(keyFailure("openai", `Check ${key}`)).not.toContain("fiction");
  }
  expect(keyFailure("gemini", "Allow access and try again.")).toBe("Allow access and try again.");
});
