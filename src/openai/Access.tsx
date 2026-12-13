import { invoke } from "@tauri-apps/api/core";
import { createContext, type PropsWithChildren, use, useEffect, useState } from "react";
import { type Hosted, type Options, providers } from "../conversation/partners";
import { explain } from "../desktop";
import type { Preferences } from "../preferences";
import { useNotice } from "../ui/Notices";
import { enterKey, failure, keyStatus, type Status } from "./client";

type KeyAction = "save" | "session" | "restore" | "forget" | "delete";
export type KeyAccess = {
  busy: boolean;
  status?: Status;
  error: string;
  change: (action: KeyAction) => Promise<void>;
};
type Action = KeyAction | "disable" | "enable";
type Access = Omit<KeyAccess, "change"> & {
  enabled: boolean;
  english: boolean;
  conversation: KeyAccess;
  change: (action: Action) => Promise<void>;
};
const context = createContext<Access | null>(null);
const remember = {
  openai: "rememberKey",
  gemini: "rememberGemini",
  openrouter: "rememberOpenrouter",
} as const;

export function useAccess() {
  const current = use(context);
  if (!current) throw new Error("Missing OpenAI settings");
  return current;
}

export function editKey(provider: Hosted, action: KeyAction) {
  if (action === "forget" || action === "delete") {
    const saved = action === "delete";
    return provider === "openai"
      ? invoke<Status>("forget_openai_key", { saved })
      : invoke<Status>("forget_provider_key", { provider, saved });
  }
  const source = action === "restore" ? "keychain" : action;
  if (provider !== "openai") return invoke<Status>("set_provider_key", { provider, source });
  return source === "keychain"
    ? invoke<Status>("set_openai_key", { source })
    : enterKey(source === "save");
}

export async function currentKey(provider: Hosted, remembered: boolean, current: () => boolean) {
  const previous = await (provider === "openai"
    ? keyStatus()
    : invoke<Status>("provider_status", { provider }));
  return current() && remembered && previous.storage === "none"
    ? editKey(provider, "restore")
    : previous;
}

function keyFailure(provider: Hosted, cause: unknown) {
  const message = explain(cause);
  if (/(?:sk-|AQ\.|AIza|bearer\s+)[\w-]{8,}/i.test(message)) {
    return `Couldn’t update your ${providers[provider]} key.`;
  }
  return provider === "openai" ? failure(cause) : message;
}

export function useNativeKey(
  provider: Hosted | null,
  { settings, update }: Options,
  inspect = true,
) {
  const notice = useNotice();
  const [status, setStatus] = useState<Status>();
  const [pending, wait] = useState(false);
  const [error, fail] = useState("");
  const remembered = provider ? settings[remember[provider]] : false;
  const checking = Boolean(provider && inspect && !status && !error && !pending);
  const busy = checking || pending;

  useEffect(() => {
    if (!checking || !provider) return;
    let current = true;
    currentKey(provider, remembered, () => current).then(
      (next) => {
        if (current) setStatus(next);
      },
      (cause) => {
        if (current) fail(keyFailure(provider, cause));
      },
    );
    return () => {
      current = false;
    };
  }, [checking, provider, remembered]);

  async function change(action: KeyAction, patch: Partial<Preferences> = {}) {
    if (busy || !provider) return;
    fail("");
    wait(true);
    try {
      const next = await editKey(provider, action);
      setStatus(next);
      update({ ...patch, [remember[provider]]: next.storage === "keychain" });
      if (action === "delete") notice({ message: `Saved ${providers[provider]} key removed.` });
    } catch (cause) {
      fail(keyFailure(provider, cause));
    } finally {
      wait(false);
    }
  }
  return { status, busy, error, change };
}

export function OpenAIAccess({ settings, update, children }: PropsWithChildren<Options>) {
  const selected = settings.partner.provider === "openai";
  const key = useNativeKey(
    "openai",
    { settings, update },
    selected || (settings.provider && settings.rememberKey),
  );

  async function change(action: Action) {
    if (key.busy) return;
    if (action === "enable" || (action === "disable" && selected)) {
      update({ provider: action === "enable" });
      return;
    }
    await key.change(action === "disable" ? "forget" : action, { provider: action !== "disable" });
  }

  return (
    <context.Provider
      value={{
        ...key,
        enabled: settings.provider,
        english: settings.english,
        conversation: key,
        change,
      }}
    >
      {children}
    </context.Provider>
  );
}
