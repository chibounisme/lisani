import { Channel, invoke } from "@tauri-apps/api/core";
import { useEffect, useSyncExternalStore } from "react";
import { explain } from "../desktop";
import { useNotice } from "../ui/Notices";

type Info = { status: "installed" | "damaged" | "missing" | "unsupported"; bytes: number };
type Local = {
  info?: Info;
  phase: "idle" | "checking" | "downloading" | "cancelling" | "removing";
  received: number;
  error: string;
};

let state: Local = { phase: "idle", received: 0, error: "" };
const listeners = new Set<() => void>();
function subscribe(change: () => void) {
  listeners.add(change);
  return () => listeners.delete(change);
}
function update(patch: Partial<Local>) {
  state = { ...state, ...patch };
  for (const change of listeners) change();
}

function cancelling() {
  return state.phase === "cancelling";
}

async function check() {
  if (state.phase !== "idle") return;
  update({ phase: "checking", error: "" });
  try {
    update({ info: await invoke<Info>("local_voice_status"), phase: "idle" });
  } catch (error) {
    update({ phase: "idle", error: explain(error) });
  }
}

export function useLocalVoice(wanted: boolean) {
  const local = useSyncExternalStore(subscribe, () => state);
  const notify = useNotice();
  useEffect(() => {
    if (wanted && !state.info) void check();
  }, [wanted]);

  async function install() {
    const info = state.info;
    if (!info || state.phase !== "idle") return;
    notify({ id: "local-voice", message: "" });
    update({ phase: "downloading", error: "", received: 0 });
    const progress = new Channel<number>();
    progress.onmessage = (received) => {
      if (state.phase === "downloading" && received > state.received) update({ received });
    };
    try {
      await invoke("download_local_voice", { progress, confirmed: true });
      update({ phase: "idle", info: { ...info, status: "installed" } });
      notify({
        id: "local-voice",
        message: "Local voice installed. Try Test voice before practice.",
      });
    } catch (error) {
      const cancelled = cancelling();
      update({ phase: "idle", error: cancelled ? "" : explain(error) });
      if (!cancelled)
        notify({
          id: "local-voice",
          message: "Local voice download failed.",
          error: true,
          action: { label: "Retry", run: install },
        });
    } finally {
      progress.onmessage = () => {};
    }
  }

  async function cancel() {
    if (state.phase !== "downloading") return;
    update({ phase: "cancelling" });
    const pending = state;
    try {
      await invoke("cancel_local_voice");
    } catch (error) {
      if (pending === state) update({ phase: "downloading", error: explain(error) });
    }
  }

  async function remove() {
    const info = state.info;
    if (!info || state.phase !== "idle") return;
    notify({ id: "local-voice", message: "" });
    update({ phase: "removing", error: "" });
    try {
      await invoke("remove_local_voice");
      update({ phase: "idle", info: { ...info, status: "missing" } });
    } catch (error) {
      update({ phase: "idle", error: explain(error) });
    }
  }

  return { ...local, check, install, cancel, remove };
}
