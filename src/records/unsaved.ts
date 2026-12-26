import { invoke } from "@tauri-apps/api/core";

let protectedWrites = false;

export function protectChanges(pending: boolean) {
  if (typeof window === "undefined" || pending === protectedWrites) return;
  protectedWrites = pending;
  void invoke("protect_changes", { pending }).catch(() => {
    if (protectedWrites === pending) protectedWrites = !pending;
  });
}
