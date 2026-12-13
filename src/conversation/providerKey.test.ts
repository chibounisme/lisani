import { invoke } from "@tauri-apps/api/core";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test, vi } from "vitest";
import { currentKey, editKey, type KeyAccess, OpenAIAccess, useAccess } from "../openai/Access";
import { defaults, type Preferences } from "../preferences";
import { NoticeProvider } from "../ui/Notices";
import { ProviderKey, useProviderKey } from "./ProviderKey";
import type { Options, Provider } from "./partners";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../platform", () => ({ mac: true }));
beforeEach(() => vi.resetAllMocks());

const inactive = { storage: "none", revision: 0 };
const saved = { storage: "keychain", revision: 1 };

test("provider keys stay in native prompts and deletion is separate from disconnect", async () => {
  for (const provider of ["gemini", "openrouter"] as const) {
    vi.mocked(invoke).mockClear();
    for (const action of ["session", "save", "restore", "forget", "delete"] as const) {
      await editKey(provider, action);
    }
    expect(vi.mocked(invoke).mock.calls).toEqual([
      ["set_provider_key", { provider, source: "session" }],
      ["set_provider_key", { provider, source: "save" }],
      ["set_provider_key", { provider, source: "keychain" }],
      ["forget_provider_key", { provider, saved: false }],
      ["forget_provider_key", { provider, saved: true }],
    ]);
  }
});

test("only a remembered disconnected provider can ask for a saved key", async () => {
  vi.mocked(invoke)
    .mockResolvedValueOnce(inactive)
    .mockResolvedValueOnce({ storage: "session", revision: 2 })
    .mockResolvedValueOnce(inactive)
    .mockResolvedValueOnce(saved);
  const provider = "gemini";
  await currentKey(provider, false, () => true);
  const session = await currentKey(provider, true, () => true);
  expect(session.storage).toBe("session");
  expect(await currentKey(provider, true, () => true)).toEqual(saved);
  expect(vi.mocked(invoke).mock.calls).toEqual([
    ["provider_status", { provider }],
    ["provider_status", { provider }],
    ["provider_status", { provider }],
    ["set_provider_key", { provider, source: "keychain" }],
  ]);
});

test("switching providers while checking status cancels a late restore", async () => {
  vi.mocked(invoke).mockResolvedValueOnce(inactive);
  let current = true;
  const pending = currentKey("openrouter", true, () => current);
  current = false;
  await pending;
  expect(vi.mocked(invoke).mock.calls).toEqual([["provider_status", { provider: "openrouter" }]]);
});

type Capture = { key?: KeyAccess; coach?: ReturnType<typeof useAccess> };

function Probe({
  capture,
  provider,
  options,
}: {
  capture: Capture;
  provider: Provider;
  options: Options;
}) {
  capture.coach = useAccess();
  capture.key = useProviderKey(provider, options);
  return null;
}

function mount(provider: Provider, settings: Preferences = defaults) {
  const update = vi.fn();
  const options = { settings, update };
  const capture: Capture = {};
  const probe = createElement(Probe, { capture, provider, options });
  const access = createElement(OpenAIAccess, options, probe);
  renderToStaticMarkup(createElement(NoticeProvider, null, access));
  if (!capture.key || !capture.coach) throw new Error("Missing key controls");
  return { key: capture.key, coach: capture.coach, update };
}

test("local access has no key operations, even when a hosted key was remembered", async () => {
  const { key, update } = mount("local", { ...defaults, rememberGemini: true });
  expect(key.busy).toBe(false);
  expect(key.status).toBeUndefined();
  await key.change("restore");
  await key.change("session");
  expect(invoke).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
});

test("conversation key changes never opt into coaching and use the same native entry", async () => {
  const { key, coach, update } = mount("openai");
  expect(key).toBe(coach.conversation);
  expect(coach.enabled).toBe(false);
  vi.mocked(invoke).mockResolvedValueOnce(saved).mockResolvedValueOnce(inactive);
  await key.change("save");
  await key.change("forget");
  expect(update.mock.calls).toEqual([[{ rememberKey: true }], [{ rememberKey: false }]]);
  expect(vi.mocked(invoke).mock.calls).toEqual([
    ["set_openai_key", { source: "save" }],
    ["forget_openai_key", { saved: false }],
  ]);
});

test("failed key changes keep the prior reconnect preference", async () => {
  const { key, update } = mount("openai");
  vi.mocked(invoke).mockRejectedValueOnce("The vault is locked.");
  await key.change("delete");
  expect(update).not.toHaveBeenCalled();
});

test("entry is a native action and a saved key has distinct disconnect and removal actions", () => {
  const render = (storage: "none" | "keychain") =>
    renderToStaticMarkup(
      createElement(ProviderKey, {
        provider: "gemini",
        access: { busy: false, error: "", change: vi.fn(), status: { storage, revision: 2 } },
      }),
    );
  const empty = render("none");
  expect(empty).toContain("Create API key");
  expect(empty).toContain("Use key until I quit");
  expect(empty).toContain("Save in Keychain");
  expect(empty).not.toContain("<input");
  const active = render("keychain");
  expect(active).toContain("Stop using key");
  expect(active).toContain("Replace key");
  expect(active).toContain("Remove saved key");
});
