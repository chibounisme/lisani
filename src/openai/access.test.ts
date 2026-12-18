import { invoke } from "@tauri-apps/api/core";
import { expect, test, vi } from "vitest";
import { editKey, keyFailure } from "./Access";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

test("key operations send only the OpenAI identifier, action, revision and confirmation", async () => {
  for (const action of ["add", "replace", "restore", "remove"] as const) {
    await editKey(action, 4);
  }
  expect(vi.mocked(invoke).mock.calls).toEqual([
    ["set_provider_key", { provider: "openai", action: "add", revision: 4 }],
    ["set_provider_key", { provider: "openai", action: "replace", revision: 4 }],
    ["set_provider_key", { provider: "openai", action: "restore", revision: 4 }],
    ["remove_provider_key", { provider: "openai", revision: 4, confirmed: true }],
  ]);
});

test("key errors hide credentials even in formats Lisani no longer accepts", () => {
  for (const key of [
    "sk-fiction",
    "sk-or-v1-fiction",
    "AQ.fiction",
    "AIzafiction",
    "Bearer fiction",
  ]) {
    expect(keyFailure(`Check ${key}`)).not.toContain("fiction");
  }
  expect(keyFailure("Allow access and try again.")).toBe("Allow access and try again.");
});
