import type { Scene, Setup } from "../../src/conversation/api";
import type { UsageRecord } from "../../src/usage/totals";

type Args = {
  id?: number;
  recordedMs?: number;
  videoMs?: number;
  setup?: Setup;
  scene?: Scene;
  recordingId?: number;
  attempt?: number;
  camera?: boolean;
  sdp?: string;
  confirmed?: boolean;
  provider?: string;
  page?: string;
  action?: string;
  key?: string;
  revision?: number;
};
type Response = { input?: string; output: string; late?: string };
declare global {
  interface Window {
    conversation: (command: string, args: Args) => Promise<unknown> | undefined;
    simulateLive: (phase: "opening" | "audio") => Promise<Response>;
  }
}

export function conversationBridge() {
  const commands = new Set([
    "provider_status",
    "set_provider_key",
    "save_onboarding_key",
    "remove_provider_key",
    "open_provider_page",
    "begin_conversation",
    "live_offer",
    "end_conversation",
    "list_usage",
    "clear_usage",
  ]);
  const storage = sessionStorage;
  let next = 0;
  let active: { id: number; setup: Setup; usageId?: number } | undefined;

  function usage(): UsageRecord[] {
    return JSON.parse(localStorage.getItem("usage") ?? "[]");
  }

  function count(name: string) {
    storage.setItem(name, String(Number(storage.getItem(name)) + 1));
  }

  function verify(setup: Setup) {
    if (setup.model !== "gpt-live-1.2" || setup.voice !== "marin" || !setup.live)
      throw "Unknown model.";
    if (window.openaiRevision() !== setup.revision) throw "The OpenAI key changed.";
  }

  window.simulateLive = async (phase) => {
    const call = active;
    if (!call?.usageId) throw "Missing conversation.";
    verify(call.setup);
    count("conversationReplies");
    storage.setItem("conversationState", "waiting");
    const matches = (key: string) => {
      const mode = storage.getItem(key);
      return mode === phase || mode === "speech" || (phase === "audio" && mode === "reply");
    };
    if (matches("conversationDelay")) {
      await new Promise<void>((resolve) =>
        window.addEventListener("conversation-continue", () => resolve(), { once: true }),
      );
    }
    if (active !== call) throw "error.callEnded";
    if (matches("conversationFailure")) {
      storage.setItem("conversationState", "failed");
      throw "error.noReply";
    }
    verify(call.setup);
    const opening = phase === "opening";
    const arabic = call.setup.language === "Arabic";
    const first = arabic ? "هل يناسبك يوم الثلاثاء؟" : "Does Tuesday work for you?";
    const reply = arabic ? "متى يناسبك يوم الخميس؟" : "What time on Thursday works for you?";
    storage.setItem("conversationState", "done");
    return {
      input: opening
        ? undefined
        : (storage.getItem("finalReading") ??
          "I would wait due to the fact that the checkout is broken."),
      late: opening ? undefined : (storage.getItem("lateReading") ?? undefined),
      output: storage.getItem("conversationText") ?? (opening ? first : reply),
    };
  };

  async function invoke(command: string, args: Args = {}) {
    if (("key" in args && command !== "save_onboarding_key") || (args.setup && "key" in args.setup))
      throw "Unexpected key data.";
    count(command);
    switch (command) {
      case "list_usage": {
        const rows = usage();
        if (!rows.some((row) => row.kind === "live")) return rows;
        const links = (await window.archiveNative("usage_links", {})) as {
          root: number;
          id: string;
        }[];
        for (const row of rows) {
          if (row.kind !== "live" || row.id !== row.sessionId) continue;
          const matches = links.filter((link) => link.root === row.id);
          if (matches.length === 1) row.callId = matches[0]?.id;
        }
        return rows;
      }
      case "clear_usage":
        if (args.confirmed !== true) throw "error.confirmUsage";
        if (active) throw "error.finishCall";
        localStorage.removeItem("usage");
        return;
      case "open_provider_page":
        if (!args.page || !["openai", "openaiUsage", "openaiPricing"].includes(args.page))
          throw "Unknown page.";
        storage.setItem("providerPage", args.page);
        return;
      case "begin_conversation": {
        if (active || !args.confirmed || !args.setup || !args.scene)
          throw "Confirm your partner first.";
        verify(args.setup);
        storage.setItem("sceneShared", JSON.stringify(args.scene));
        active = { id: ++next, setup: args.setup };
        count("conversationStarts");
        storage.setItem("conversationSetup", JSON.stringify(active.setup));
        return active.id;
      }
      case "live_offer": {
        if (!active || active.id !== args.id || active.usageId || !args.sdp)
          throw "Unexpected offer.";
        verify(active.setup);
        active.usageId =
          usage().reduce((n, row) => Math.max(n, row.id), Number(storage.getItem("lastUsageId"))) +
          1;
        storage.setItem("lastUsageId", String(active.usageId));
        return { sdp: "lisani-smoke", video: !!args.camera, usageId: active.usageId };
      }
      case "end_conversation": {
        count("conversationEnds");
        if (!active || args.id !== active.id) return;
        if (active.usageId) {
          const id = active.usageId;
          const row: UsageRecord = {
            id,
            sessionId: id,
            createdMs: Date.now(),
            model: active.setup.model,
            kind: "live",
            durationMs: args.recordedMs ?? 0,
            answers: 0,
            videoMs: args.videoMs ?? 0,
            activeMs: 60000,
            tokens: null,
            costUsd: 0.05,
          };
          localStorage.setItem("usage", JSON.stringify([row, ...usage()]));
        }
        active = undefined;
        storage.setItem("conversationState", "ended");
        return;
      }
      default:
        return window.providerKey(command, args);
    }
  }

  window.conversation = (command, args) => {
    if (command === "clear_session") active = undefined;
    return commands.has(command) ? invoke(command, args) : undefined;
  };
}
