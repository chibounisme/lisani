import type { Scene, Setup, Turn } from "../src/conversation/api";
import type { Status } from "../src/openai/client";

type Args = {
  id?: number;
  setup?: Setup;
  scene?: Scene | null;
  turn?: Turn;
  confirmed?: boolean;
  provider?: string;
  page?: string;
  source?: string;
  saved?: boolean;
  progress?: { onmessage: (event: unknown) => void };
};

declare global {
  interface Window {
    conversation: (command: string, args: Args) => Promise<unknown> | undefined;
  }
}

export function conversationBridge() {
  const keys = new Map<string, Status>();
  const pages = new Set([
    "openai",
    "gemini",
    "openrouter",
    "openaiUsage",
    "geminiUsage",
    "openrouterUsage",
    "localLicense",
    "geminiTerms",
    "ollama",
    "ollamaPrivacy",
    "pocket",
    "kokoro",
  ]);
  const commands = new Set([
    "provider_status",
    "set_provider_key",
    "forget_provider_key",
    "open_provider_page",
    "local_voice_status",
    "download_local_voice",
    "cancel_local_voice",
    "remove_local_voice",
    "begin_conversation",
    "conversation_reply",
    "end_conversation",
  ]);
  const storage = sessionStorage;
  const bytes = 1_420_000_000;
  let next = 0;
  let active: { id: number; setup: Setup; preview: boolean; started: boolean } | undefined;
  let cancel: (() => void) | undefined;

  function count(name: string) {
    storage.setItem(name, String(Number(storage.getItem(name)) + 1));
  }

  function key(command: string, args: Args) {
    const provider = args.provider;
    if (provider === "openai") {
      return window.features.invoke(command.replace("provider", "openai"), args, "installed");
    }
    if (provider !== "gemini" && provider !== "openrouter") throw "Choose a provider.";
    const previous = keys.get(provider) ?? { storage: "none", revision: 0 };
    if (command === "provider_status") return previous;
    const saved = `${provider}Saved`;
    const updated: Status = { storage: "none", revision: previous.revision + 1 };
    if (command === "forget_provider_key") {
      if (args.saved) storage.removeItem(saved);
    } else {
      if (args.source !== "session" && args.source !== "save" && args.source !== "keychain")
        throw "Choose how to use the key.";
      if (args.source === "keychain") {
        count(`${provider}Restores`);
        if (storage.getItem("locked")) throw "The vault is locked.";
        if (!storage.getItem(saved)) throw "No saved key for this provider.";
      }
      if (args.source === "save") storage.setItem(saved, "yes");
      updated.storage = args.source === "session" ? "session" : "keychain";
    }
    keys.set(provider, updated);
    return updated;
  }

  async function verify(setup: Setup) {
    const model = setup.model;
    if (model.startsWith("qwen") || model === "lfm3-audio-2b") {
      if (setup.revision !== undefined) throw "Local voice cannot use a key.";
      if (model === "lfm3-audio-2b" && storage.getItem("localVoice") !== "installed")
        throw "Install the local model first.";
      return;
    }
    if (model === "gemini-4-live" && !setup.professional) throw "Check Gemini eligibility.";
    const state = model.startsWith("gpt-")
      ? await window.features.invoke("openai_status", {}, "installed")
      : keys.get(model.startsWith("gemini-") ? "gemini" : "openrouter");
    if (
      !state ||
      typeof state !== "object" ||
      !("revision" in state) ||
      !("storage" in state) ||
      state.storage === "none" ||
      state.revision !== setup.revision
    ) {
      throw "The provider key changed.";
    }
  }

  async function pause(id: number, phase: string) {
    const matches = (key: string) => {
      const mode = storage.getItem(key);
      return mode === phase || (phase !== "speech" && mode === "reply");
    };
    if (matches("conversationDelay")) {
      await new Promise<void>((resolve) =>
        window.addEventListener("conversation-continue", () => resolve(), { once: true }),
      );
    }
    if (active?.id !== id) throw "This conversation has ended.";
    if (matches("conversationFailure")) {
      active = undefined;
      storage.setItem("conversationState", "failed");
      throw phase === "speech"
        ? "Can’t play audio. Check your output device."
        : "The provider could not reply.";
    }
  }

  async function reply({ id, turn, progress }: Args) {
    if (!active || !turn || id !== active.id || !progress) throw "Missing conversation.";
    const session = active;
    await verify(session.setup);
    if (session.started === (turn.kind === "opening")) throw "Unexpected opening.";
    session.started = true;
    count("conversationReplies");
    storage.setItem("conversationTurn", JSON.stringify(turn));
    storage.setItem("conversationState", "waiting");
    await pause(id, turn.kind);
    const text =
      storage.getItem("conversationText") ??
      (turn.kind === "opening"
        ? "Does Tuesday work for you?"
        : "What time on Thursday works for you?");
    progress.onmessage({ kind: "caption", text });
    if (session.setup.voice !== "system" && !storage.getItem("conversationSilent")) {
      storage.setItem("conversationState", "speaking");
      progress.onmessage({ kind: "audio" });
      await pause(id, "speech");
    }
    storage.setItem("conversationState", "done");
    if (session.preview) active = undefined;
    return { text, costUsd: session.setup.revision === undefined ? null : 0.002 };
  }

  async function invoke(command: string, args: Args) {
    if ("key" in args || (args.setup && "key" in args.setup)) throw "Unexpected key data.";
    count(command);
    switch (command) {
      case "open_provider_page":
        if (!args.page || !pages.has(args.page)) throw "Unknown page.";
        storage.setItem("providerPage", args.page);
        return;
      case "local_voice_status":
        return { status: storage.getItem("localVoice") ?? "missing", bytes };
      case "download_local_voice":
        if (!args.confirmed || !args.progress) throw "Confirm download.";
        args.progress.onmessage(600_000_000);
        if (storage.getItem("delayLocalVoice")) {
          await new Promise<void>((resolve, reject) => {
            const install = () => resolve();
            cancel = () => {
              window.removeEventListener("install-local-voice", install);
              reject("Download cancelled.");
            };
            window.addEventListener("install-local-voice", install, { once: true });
          });
        }
        cancel = undefined;
        if (storage.getItem("failLocalVoice")) throw "Download unavailable.";
        storage.setItem("localVoice", "installed");
        return;
      case "cancel_local_voice":
        cancel?.();
        cancel = undefined;
        return;
      case "remove_local_voice":
        if (storage.getItem("failVoiceRemoval")) {
          storage.setItem("localVoice", "damaged");
          throw "Couldn’t remove all local voice files.";
        }
        storage.setItem("localVoice", "missing");
        return;
      case "begin_conversation":
        if (active || !args.confirmed || !args.setup) throw "Confirm your partner first.";
        await verify(args.setup);
        active = { id: ++next, setup: args.setup, preview: !args.scene, started: false };
        count("conversationStarts");
        storage.setItem("conversationPreview", active.preview ? "yes" : "no");
        storage.setItem("conversationSetup", JSON.stringify(active.setup));
        return active.id;
      case "conversation_reply":
        return reply(args);
      case "end_conversation":
        count("conversationEnds");
        if (active && args.id === active.id) {
          active = undefined;
          storage.setItem("conversationState", "ended");
        }
        return;
      default:
        return key(command, args);
    }
  }

  window.conversation = (command, args) => {
    if (command === "clear_session") active = undefined;
    if (["openai_status", "set_openai_key", "forget_openai_key"].includes(command)) count(command);
    return commands.has(command) ? invoke(command, args) : undefined;
  };
}
