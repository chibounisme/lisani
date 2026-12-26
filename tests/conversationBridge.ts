import type { Scene, Setup, Turn } from "../src/conversation/api";
import type { UsageRecord } from "../src/usage/totals";

type Args = {
  id?: number;
  recordedMs?: number;
  answers?: number;
  videoMs?: number;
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

export function conversationBridge() {
  const models = new Set(["gpt-live-1.2"]);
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
        answers: number;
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
    const arabic = session.setup.language === "Arabic";
    const text =
      turn.kind === "feedback"
        ? arabic
          ? "جرّب اقتراح وقت محدد."
          : "Try offering a specific time."
        : (storage.getItem("conversationText") ??
          (session.preview
            ? "Hello there."
            : turn.kind === "opening"
              ? arabic
                ? "هل يناسبك يوم الثلاثاء؟"
                : "Does Tuesday work for you?"
              : "What time on Thursday works for you?"));
    const spoken = turn.kind !== "feedback";
    const silent = spoken && storage.getItem("conversationSilent");
    if (turn.kind !== "feedback") progress.onmessage({ kind: "caption", text });
    if (spoken && !silent) {
      storage.setItem("conversationState", "speaking");
      progress.onmessage({ kind: "audio" });
      if (storage.getItem("conversationDelay") !== "speech") await pause(id, "speech");
    }
    verify(session.setup);
    storage.setItem("conversationState", "done");
    if (turn.kind === "audio") session.answers++;
    if (turn.kind === "feedback") {
      const answers = session.answers;
      const assessment = {
        answers,
        clarity: {
          rating: "yes",
          reason: arabic ? "كان الاختيار النهائي واضحًا." : "The final choice was clear.",
          evidence: [1],
        },
        relevance: {
          rating: "yes",
          reason: arabic ? "تناولت الإجابة السؤال." : "The response addressed the question.",
          evidence: [answers],
        },
        goal: storage.getItem("missingGoal")
          ? {
              rating: "insufficient",
              reason: arabic ? "لم يتضح الهدف المحدد." : "A specific goal was missing.",
              evidence: [],
            }
          : {
              rating: "partly",
              reason: arabic
                ? "ما زال أحد التفاصيل بحاجة إلى تأكيد."
                : "One detail still needs confirmation.",
              evidence: [answers],
            },
      };
      return { text, assessment };
    }
    return { text };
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
        active = {
          id: ++next,
          setup: args.setup,
          preview: !args.scene,
          started: false,
          answers: 0,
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
          const rows = usage();
          const id = rows.reduce((n, row) => Math.max(n, row.id), 0) + 1;
          const { preview, setup } = active;
          const row = {
            id,
            sessionId: id,
            createdMs: Date.now(),
            model: setup.model,
            kind: preview ? "test" : "live",
            durationMs: args.recordedMs ?? 0,
            answers: args.answers ?? 0,
            videoMs: args.videoMs ?? 0,
            activeMs: preview ? 2000 : 60000,
            tokens: null,
            costUsd: preview ? 0.0125 : 0.05,
          };
          localStorage.setItem("usage", JSON.stringify([row, ...rows]));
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
