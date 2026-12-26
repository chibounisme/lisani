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
import { openAI, type Partner } from "../conversation/partners";
import { explain } from "../desktop";
import { messages } from "../i18n/messages";
import { rejectedKey } from "../i18n/providerErrors";
import { useNotice } from "../ui/Notices";

export type Status = { state: "missing" | "saved" | "ready"; revision: number };
type Action = "inspect" | "restore" | "add" | "replace" | "remove";
type Request = Exclude<Action, "add"> | { key: string } | { connect: AbortSignal };
type State = { status?: Status; pending?: Action; error?: string };
const provider = openAI.id;
const context = createContext<ReturnType<typeof useKey> | null>(null);

export function useProviderAccess() {
  const current = use(context);
  if (!current) throw new Error("Missing provider access");
  return current;
}

export function editKey(action: Exclude<Action, "inspect">, revision: number) {
  return action === "remove"
    ? invoke<Status>("remove_provider_key", { provider, revision, confirmed: true })
    : invoke<Status | null>("set_provider_key", { provider, action, revision });
}

export function keyFailure(cause: unknown) {
  const message = explain(cause);
  return /sk-|AQ\.|AIza|bearer\s/i.test(message)
    ? messages.en.keyMessages.failed(openAI.name)
    : message;
}

function inspect() {
  return invoke<Status>("provider_status", { provider });
}

function useKey(enabled: boolean) {
  const notice = useNotice();
  const [{ status, pending, error }, set] = useState<State>({});
  const [rejectedRevision, reject] = useState<number>();
  const running = useRef(false);
  const automatic =
    !enabled || pending || error
      ? null
      : !status
        ? "inspect"
        : status.state === "saved"
          ? "restore"
          : null;

  async function change(request: Request, report?: (message: string) => void) {
    if (running.current) return false;
    const connecting = typeof request === "object" && "connect" in request;
    const onboarding = typeof request === "object" && "key" in request;
    if (onboarding && status?.state !== "missing") return false;
    running.current = true;
    let current = status;
    try {
      // Only an explicit Connect can follow a lookup with a native key prompt.
      // Use the revision we just read, even if React hasn't rendered it yet.
      if (request === "inspect" || (connecting && current?.state !== "ready")) {
        current = undefined;
        set({ pending: "inspect" });
        current = await inspect();
        if (!connecting) {
          set({ status: current });
          return true;
        }
        if (request.connect.aborted) {
          set({ status, error });
          return false;
        }
      }
      if (!current) return false;
      if (connecting && current.state === "ready") {
        set({ status: current });
        return true;
      }
      const action =
        typeof request === "string" ? request : current.state === "saved" ? "restore" : "add";
      set({ status: current, pending: action });
      const next = onboarding
        ? await invoke<Status>("save_onboarding_key", {
            key: request.key,
            revision: current.revision,
          })
        : await editKey(action, current.revision);
      set(next ? { status: next } : { status: current, error });
      if (next && action === "remove")
        notice({
          id: "key",
          message: (language) => messages[language].keyMessages.removed(openAI.name),
        });
      if (next && action === "replace")
        notice({
          id: "key",
          message: (language) => messages[language].keyMessages.replaced(openAI.name),
        });
      return !!next;
    } catch (cause) {
      const message = keyFailure(cause);
      if (connecting && request.connect.aborted) {
        set({ status, error });
      } else if (report) {
        set({ status, error });
        report(message);
      } else {
        set({ status: current, error: message });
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

  return {
    provider: openAI,
    status,
    error,
    pending,
    busy: !!pending || !!automatic,
    change,
    locked: pending === "add" || pending === "replace",
    rejected: rejectedRevision !== undefined && status?.revision === rejectedRevision,
    handleRejection(cause: unknown, revision?: number) {
      if (cause !== rejectedKey || revision === undefined || revision !== status?.revision)
        return false;
      reject(revision);
      return true;
    },
  };
}

export function ProviderAccess({
  selected,
  children,
}: PropsWithChildren<{ selected?: Partner["provider"] }>) {
  const access = useKey(selected === openAI.id);
  return <context.Provider value={access}>{children}</context.Provider>;
}
