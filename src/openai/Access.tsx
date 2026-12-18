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
import { explain } from "../desktop";
import { messages } from "../i18n/messages";
import { useNotice } from "../ui/Notices";

export type Status = { state: "missing" | "saved" | "ready"; revision: number };
type Action = "inspect" | "restore" | "add" | "replace" | "remove";
type State = { status?: Status; pending?: Action; error?: string };
const provider = "openai";
type Access = ReturnType<typeof useKey> & {
  preview: (enabled: boolean) => void;
};
const context = createContext<Access | null>(null);

export function useOpenAIKey() {
  const current = use(context);
  if (!current) throw new Error("Missing OpenAI key context");
  return current;
}

export function editKey(action: Exclude<Action, "inspect">, revision: number) {
  return action === "remove"
    ? invoke<Status>("remove_provider_key", { provider, revision, confirmed: true })
    : invoke<Status | null>("set_provider_key", { provider, action, revision });
}

export function keyFailure(cause: unknown) {
  const message = explain(cause);
  return /sk-|AQ\.|AIza|bearer\s/i.test(message) ? messages.en.keyMessages.failed : message;
}

function useKey(enabled: boolean) {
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

  async function change(request: Action | { key: string }, report?: (message: string) => void) {
    if (running.current) return false;
    const action = typeof request === "string" ? request : "add";
    if (typeof request !== "string" && status?.state !== "missing") return false;
    running.current = true;
    set({ status: action === "inspect" ? undefined : status, pending: action });
    try {
      const next =
        action === "inspect" || !status
          ? await invoke<Status>("provider_status", { provider })
          : typeof request === "string"
            ? await editKey(action, status.revision)
            : await invoke<Status>("save_onboarding_key", {
                key: request.key,
                revision: status.revision,
              });
      set(next ? { status: next } : { status, error });
      if (next && action === "remove")
        notice({ id: "key", message: (language) => messages[language].keyMessages.removed });
      if (next && action === "replace")
        notice({ id: "key", message: (language) => messages[language].keyMessages.replaced });
      return !!next;
    } catch (cause) {
      const message = keyFailure(cause);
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

export function ProviderAccess({ enabled, children }: PropsWithChildren<{ enabled: boolean }>) {
  const [previewing, preview] = useState(false);
  const access = useKey(previewing || enabled);

  return <context.Provider value={{ ...access, preview }}>{children}</context.Provider>;
}
