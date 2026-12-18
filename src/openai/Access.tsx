import { invoke } from "@tauri-apps/api/core";
import {
  createContext,
  type PropsWithChildren,
  use,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { type Hosted, providers } from "../conversation/partners";
import { explain } from "../desktop";
import { keyMessages } from "../i18n/messages";
import type { Preferences } from "../preferences";
import { useNotice } from "../ui/Notices";
import { SavedKeys } from "../ui/SavedKeys";

export type Status = { state: "missing" | "saved" | "ready"; revision: number };
type Action = "inspect" | "restore" | "add" | "replace" | "remove";
type State = { status?: Status; pending?: Action; error?: string };
export type KeyAccess = ReturnType<typeof useKey>;
type Access = {
  keys: Record<Hosted, KeyAccess>;
  manage: (provider?: Hosted) => void;
  preview: (provider: Hosted | null) => void;
};
const context = createContext<Access | null>(null);

export function useKeys() {
  const current = use(context);
  if (!current) throw new Error("Missing provider keys");
  return current;
}

export function editKey(provider: Hosted, action: Exclude<Action, "inspect">, revision: number) {
  return action === "remove"
    ? invoke<Status>("remove_provider_key", { provider, revision, confirmed: true })
    : invoke<Status | null>("set_provider_key", { provider, action, revision });
}

export function keyFailure(provider: Hosted, cause: unknown) {
  const message = explain(cause);
  return /sk-|AQ\.|AIza|bearer\s/i.test(message)
    ? keyMessages.failed(providers[provider])
    : message;
}

function useKey(provider: Hosted, enabled: boolean) {
  const notice = useNotice();
  const [{ status, pending, error }, set] = useState<State>({});
  const running = useRef(false);
  const automatic =
    !enabled || pending || error
      ? null
      : !status
        ? "inspect"
        : status.state === "saved"
          ? "restore"
          : null;

  async function change(action: Action, report?: (message: string) => void) {
    if (running.current) return false;
    running.current = true;
    set({ status: action === "inspect" ? undefined : status, pending: action });
    try {
      const next =
        action === "inspect" || !status
          ? await invoke<Status>("provider_status", { provider })
          : await editKey(provider, action, status.revision);
      set(next ? { status: next } : { status, error });
      if (next && action === "remove")
        notice({ message: keyMessages.removed(providers[provider]) });
      if (next && action === "replace")
        notice({ message: keyMessages.replaced(providers[provider]) });
      return !!next;
    } catch (cause) {
      const message = keyFailure(provider, cause);
      if (report) {
        set({ status, error });
        report(message);
      } else {
        set({ status: action === "inspect" ? undefined : status, error: message });
      }
      return false;
    } finally {
      running.current = false;
    }
  }

  const check = useEffectEvent(change);
  useEffect(() => {
    if (automatic) void check(automatic);
  }, [automatic]);

  return { status, error, pending, busy: !!pending || !!automatic, change };
}

export function ProviderAccess({
  settings,
  children,
}: PropsWithChildren<{ settings: Preferences }>) {
  const [managing, show] = useState<Hosted | "all" | null>(null);
  const [previewing, preview] = useState<Hosted | null>(null);
  const selected = previewing ?? (settings.firstRun ? "off" : settings.partner.provider);
  const keys = {
    openai: useKey("openai", (!settings.firstRun && settings.provider) || selected === "openai"),
    gemini: useKey("gemini", selected === "gemini"),
    openrouter: useKey("openrouter", selected === "openrouter"),
  };
  function manage(provider?: Hosted) {
    for (const key of Object.values(keys)) {
      if (key.status?.state === "ready" || (key.status?.state === "saved" && key.error)) continue;
      void key.change("inspect");
    }
    show(provider ?? "all");
  }
  return (
    <context.Provider value={{ keys, manage, preview }}>
      {children}
      {managing && <SavedKeys keys={keys} selected={managing} close={() => show(null)} />}
    </context.Provider>
  );
}
