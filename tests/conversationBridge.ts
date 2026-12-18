import type { Scene, Setup, Turn } from "../src/conversation/api";
import type { UsageRecord } from "../src/usage/totals";

type Args = {
  id?: number;
  setup?: Setup;
  scene?: Scene | null;
  turn?: Turn;
  confirmed?: boolean;
  provider?: string;
  page?: string;
  action?: string;
  key?: string;
  revision?: number;
  progress?: { onmessage: (event: unknown) => void };
};

declare global {
  interface Window {
    conversation: (command: string, args: Args) => Promise<unknown> | undefined;
  }
}

export function conversationBridge(durationMs: number) {
  const models = new Set(["gpt-realtime-2.1-mini", "gpt-realtime-2.1", "gpt-6-luna"]);
  const commands = new Set([
    "provider_status",
    "set_provider_key",
    "save_onboarding_key",
    "remove_provider_key",
    "open_provider_page",
    "begin_conversation",
    "conversation_reply",
    "end_conversation",
    "list_usage",
    "clear_usage",
  ]);
  const storage = sessionStorage;
  let next = 0;
  let active:
    | {
        id: number;
        setup: Setup;
        preview: boolean;
        started: boolean;
        introduction: boolean;
        usageId?: number;
      }
    | undefined;

  function usage(): UsageRecord[] {
    return JSON.parse(localStorage.getItem("usage") ?? "[]");
  }

  function count(name: string) {
    storage.setItem(name, String(Number(storage.getItem(name)) + 1));
  }

  function verify(setup: Setup) {
    if (!models.has(setup.model)) throw "Unknown model.";
    if (window.openaiRevision() !== setup.revision) {
      throw "The OpenAI key changed.";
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
        : "OpenAI could not reply.";
    }
  }

  async function reply({ id, turn, progress }: Args) {
    if (!active || !turn || id !== active.id || !progress) throw "Missing conversation.";
    const session = active;
    verify(session.setup);
    if (session.started === (turn.kind === "opening")) throw "Unexpected opening.";
    session.started = true;
    count("conversationReplies");
    storage.setItem("conversationTurn", JSON.stringify(turn));
    storage.setItem("conversationState", "waiting");
    await pause(id, turn.kind);
    const text =
      turn.kind === "feedback"
        ? "Try offering a specific time."
        : (storage.getItem("conversationText") ??
          (session.introduction
            ? turn.kind === "opening"
              ? "Could you introduce yourself and tell me why you want to use Lisani?"
              : "Nice to meet you. What would you like to practise first?"
            : turn.kind === "opening"
              ? "Does Tuesday work for you?"
              : "What time on Thursday works for you?"));
    const realtime = session.setup.voice !== "system";
    const spoken = realtime && turn.kind !== "feedback";
    const silent = spoken && storage.getItem("conversationSilent");
    if (turn.kind !== "feedback") progress.onmessage({ kind: "caption", text });
    if (spoken && !silent) {
      storage.setItem("conversationState", "speaking");
      progress.onmessage({ kind: "audio" });
      await pause(id, "speech");
    }
    verify(session.setup);
    storage.setItem("conversationState", "done");
    if (session.preview) active = undefined;
    if (silent) return { text, costUsd: null };
    const rows = usage();
    const tokens = {
      input: 200,
      output: 20,
      cached: realtime ? 50 : 0,
      audioInput: realtime && turn.kind === "audio" ? 30 : 0,
      audioOutput: spoken ? 18 : 0,
    };
    const costUsd = 0.002;
    const rowId = rows.reduce((max, row) => Math.max(max, row.id), 0) + 1;
    session.usageId ??= rowId;
    rows.unshift({
      id: rowId,
      sessionId: session.usageId,
      createdMs: Date.now(),
      model: session.setup.model,
      kind: session.preview ? "test" : turn.kind === "audio" ? "answer" : turn.kind,
      durationMs: turn.kind === "audio" ? durationMs : 0,
      tokens,
      costUsd,
    });
    localStorage.setItem("usage", JSON.stringify(rows));
    if (turn.kind === "feedback") {
      const answers = rows.filter(
        (r) => r.sessionId === session.usageId && r.kind === "answer",
      ).length;
      const assessment = {
        answers,
        clarity: { rating: "yes", reason: "The final choice was clear.", evidence: [1] },
        relevance: {
          rating: "yes",
          reason: "The response addressed the question.",
          evidence: [answers],
        },
        goal: storage.getItem("missingGoal")
          ? { rating: "insufficient", reason: "A specific goal was missing.", evidence: [] }
          : {
              rating: "partly",
              reason: "One detail still needs confirmation.",
              evidence: [answers],
            },
      };
      return { text, costUsd, tokens, assessment };
    }
    return { text, costUsd, tokens };
  }

  async function invoke(command: string, args: Args = {}) {
    if (("key" in args && command !== "save_onboarding_key") || (args.setup && "key" in args.setup))
      throw "Unexpected key data.";
    count(command);
    switch (command) {
      case "list_usage":
        return usage();
      case "clear_usage":
        if (args.confirmed !== true) throw "Confirm before clearing usage.";
        if (active) throw "Finish the conversation or voice test before clearing usage.";
        localStorage.removeItem("usage");
        return;
      case "open_provider_page":
        if (!args.page || !["openai", "openaiUsage"].includes(args.page)) throw "Unknown page.";
        storage.setItem("providerPage", args.page);
        return;
      case "begin_conversation": {
        if (active || !args.confirmed || !args.setup) throw "Confirm your partner first.";
        verify(args.setup);
        storage.setItem("sceneShared", JSON.stringify(args.scene ?? null));
        const introduction =
          !!args.scene &&
          "listener" in args.scene &&
          args.scene.listener === "A friendly Lisani practice partner";
        active = {
          id: ++next,
          introduction,
          setup: args.setup,
          preview: !args.scene,
          started: false,
        };
        count("conversationStarts");
        storage.setItem("conversationPreview", active.preview ? "yes" : "no");
        storage.setItem("conversationSetup", JSON.stringify(active.setup));
        return active.id;
      }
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
        return window.providerKey(command, args);
    }
  }

  window.conversation = (command, args) => {
    if (command === "clear_session") active = undefined;
    return commands.has(command) ? invoke(command, args) : undefined;
  };
}
