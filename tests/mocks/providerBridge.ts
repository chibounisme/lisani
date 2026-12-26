import type { Status } from "../../src/openai/Access";

type Args = {
  provider?: string;
  action?: string;
  revision?: number;
  confirmed?: boolean;
  key?: string;
};

declare global {
  interface Window {
    openaiRevision: () => number | undefined;
    providerKey: (command: string, args: Args) => Promise<Status | null>;
  }
}

export function providerBridge() {
  const storage = sessionStorage;
  let status: Status | undefined;
  function count(name: string) {
    storage.setItem(name, String(Number(storage.getItem(name)) + 1));
  }
  window.openaiRevision = () => (status?.state === "ready" ? status.revision : undefined);

  window.providerKey = async (command, args) => {
    if (command === "save_onboarding_key") {
      if (storage.getItem("setupComplete")) throw "Setup already finished.";
      if (!/^sk-(?!admin-|or-)[a-zA-Z0-9_-]{9,509}$/.test(args.key ?? ""))
        throw "Enter the full API key from your OpenAI project.";
      args = { provider: "openai", revision: args.revision, action: "add" };
    }
    const { action } = args;
    if (args.provider !== "openai") throw "Unknown provider.";
    const saved = "openaiSaved";
    const previous = status ?? {
      state: storage.getItem(saved) ? "saved" : "missing",
      revision: 0,
    };
    if (command === "provider_status") {
      if (storage.getItem("delayKeyCheck") === "yes") {
        storage.setItem("delayKeyCheck", "pending");
        await new Promise<void>((resolve) =>
          window.addEventListener("finish-key-check", () => resolve(), { once: true }),
        );
      }
      if (storage.getItem("keyCheckError")) throw "Couldn’t check for a saved key. Try again.";
      return previous;
    }
    if (args.revision !== previous.revision) throw "Key changed.";
    const updated: Status = { state: "missing", revision: previous.revision + 1 };
    if (command === "remove_provider_key") {
      if (!args.confirmed) throw "Confirm removal first.";
      if (storage.getItem("refuseRemove"))
        throw "Couldn’t remove your key from this device. Try again.";
      storage.removeItem(saved);
    } else {
      if (action === "restore") {
        count("openaiRestores");
        if (storage.getItem("locked") || !storage.getItem(saved))
          throw "Couldn’t access your saved key. Allow access and try again.";
      } else {
        if (action !== "add" && action !== "replace") throw "Unknown action.";
        if (storage.getItem("cancelKey")) return null;
        if (storage.getItem("keyError")) throw storage.getItem("keyError");
        if (action === "add" && storage.getItem(saved)) throw "Already saved.";
        storage.setItem(saved, "yes");
      }
      updated.state = "ready";
    }
    status = updated;
    return updated;
  };
}
