import { Channel, invoke } from "@tauri-apps/api/core";
import { useSyncExternalStore } from "react";
import { explain } from "../desktop";

type Status = "installed" | "missing" | "damaged";
type Model = {
  status: Status | null;
  phase: "idle" | "checking" | "downloading" | "cancelling" | "removing";
  received: number;
  installation: number;
  error: string;
};

export const modelBytes = 147_964_211;
let model: Model = { status: null, phase: "idle", received: 0, installation: 0, error: "" };
let downloadId = 0;
let check: Promise<Status | null> | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function update(patch: Partial<Model>) {
  model = { ...model, ...patch };
  for (const listener of listeners) listener();
}

export function englishModel(): Readonly<Model> {
  return model;
}

export function useEnglishDownload() {
  return useSyncExternalStore(subscribe, englishModel);
}

export function useEnglishInstallation() {
  return useSyncExternalStore(subscribe, () => model.installation);
}

function verified(status: Status) {
  const installed = status === "installed" && model.status !== status;
  const error = status === "installed" || status !== model.status ? "" : model.error;
  update({ status, phase: "idle", error, installation: model.installation + Number(installed) });
}

async function checkFile() {
  try {
    const status = await invoke<Status>("model_status");
    verified(status);
    return status;
  } catch (e) {
    update({ status: null, phase: "idle", error: explain(e) });
    return null;
  }
}

export function refreshEnglishModel(): Promise<Status | null> {
  if (model.phase === "checking" && check) return check;
  if (model.phase !== "idle") return Promise.resolve(model.status);
  check = Promise.resolve().then(checkFile);
  update({ phase: "checking" });
  return check;
}

export async function downloadEnglish() {
  if (model.phase !== "idle" || model.status === null || model.status === "installed") return;
  const id = ++downloadId;
  update({ phase: "downloading", received: 0, error: "" });
  try {
    const progress = new Channel<number>();
    progress.onmessage = (received) => {
      if (downloadId === id && model.phase === "downloading" && received > model.received)
        update({ received });
    };
    // Only the native result confirms the hash check and installation.
    await invoke("download_model", { progress });
    verified("installed");
    return "installed";
  } catch (e) {
    const cancelled = englishModel().phase === "cancelling";
    update({ phase: "idle", error: explain(e) });
    if (!cancelled) return "failed";
  }
}

export async function cancelEnglish() {
  if (model.phase !== "downloading") return;
  update({ phase: "cancelling", error: "" });
  const cancelling = model;
  try {
    // The download promise settles when the native job releases its lock.
    await invoke("cancel_download");
  } catch (e) {
    if (model === cancelling) update({ phase: "downloading", error: explain(e) });
  }
}

export async function removeEnglish() {
  if (model.phase !== "idle" || model.status !== "installed") return;
  update({ phase: "removing", error: "" });
  try {
    await invoke("remove_model");
    update({ phase: "idle", status: "missing" });
    return true;
  } catch (e) {
    update({ phase: "idle", error: explain(e) });
  }
}
