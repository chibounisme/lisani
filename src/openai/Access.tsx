import { invoke } from "@tauri-apps/api/core";
import { createContext, type ReactNode, use, useEffect, useState } from "react";
import type { Preferences } from "../preferences";
import { enterKey, failure, keyStatus, type Status } from "./client";

type Action = "save" | "session" | "restore" | "forget" | "delete" | "disable" | "enable";
type Access = {
  enabled: boolean;
  english: boolean;
  busy: boolean;
  status?: Status;
  error: string;
  change: (action: Action) => Promise<void>;
};
const context = createContext<Access | null>(null);

export function useAccess() {
  const current = use(context);
  if (!current) throw new Error("Missing OpenAI settings");
  return current;
}

const restore = () => invoke<Status>("set_openai_key", { source: "keychain" });

export function OpenAIAccess({
  settings,
  update,
  children,
}: {
  settings: Preferences;
  update: (patch: Partial<Preferences>) => void;
  children: ReactNode;
}) {
  const [reconnect] = useState(settings.provider && settings.rememberKey);
  const [status, setStatus] = useState<Status>();
  const [busy, wait] = useState(reconnect);
  const [error, fail] = useState("");

  useEffect(() => {
    if (!reconnect) return;
    let current = true;
    async function start() {
      try {
        const previous = await keyStatus();
        if (!current) return;
        const active = previous.storage === "none" ? await restore() : previous;
        if (current) setStatus(active);
      } catch (e) {
        if (current) fail(failure(e));
      } finally {
        if (current) wait(false);
      }
    }
    void start();
    return () => {
      current = false;
    };
  }, [reconnect]);

  async function change(action: Action) {
    if (busy) return;
    fail("");
    if (action === "enable") {
      update({ provider: true, rememberKey: false });
      return;
    }
    wait(true);
    try {
      const next =
        action === "restore"
          ? await restore()
          : action === "save" || action === "session"
            ? await enterKey(action === "save")
            : await invoke<Status>("forget_openai_key", { saved: action === "delete" });
      setStatus(next);
      update({ provider: action !== "disable", rememberKey: next.storage === "keychain" });
    } catch (e) {
      fail(failure(e));
    } finally {
      wait(false);
    }
  }
  return (
    <context.Provider
      value={{ enabled: settings.provider, english: settings.english, busy, status, error, change }}
    >
      {children}
    </context.Provider>
  );
}
