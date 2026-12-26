import { useEffect, useRef, useState } from "react";
import { audio, explain as errorText, type Take } from "../desktop";
import { callMessages } from "../i18n/conversation";
import { review } from "../i18n/review";
import { useI18n } from "../i18n/useI18n";
import { checkpoints, reviewed } from "../live/checkpoints";
import { useProviderAccess } from "../openai/Access";
import { type Answer, recordedAnswer, useAnswers } from "../practice/useAnswers";
import { changeView } from "../ui/changeView";
import { ConversationClient, type Scene, type Setup, type Turn } from "./api";
import { appendTurn, assess, type Feedback } from "./benchmark";

type Prompt = {
  kind: "ready";
  line: string;
  followUp: boolean;
  error?: string;
};
type Submission = { prompt: Prompt; answer: Answer };
type Phase =
  | { kind: "setup" }
  | { kind: "partner"; line: string; speaking: boolean; opening: boolean }
  | Prompt
  | { kind: "checking"; prompt: Prompt }
  | { kind: "failed"; error: string; unsent?: boolean }
  | { kind: "closing" }
  | { kind: "feedback" }
  | { kind: "review"; feedback?: Feedback };

export function useConversation(onExit: (started: boolean) => void) {
  const { language, explain } = useI18n();
  const copy = callMessages[language];
  const { handleRejection } = useProviderAccess();
  const { quality } = review[language];
  const [phase, show] = useState<Phase>({ kind: "setup" });
  const [session, select] = useState<{ client: ConversationClient; scene: Scene }>();
  const { responses: answers, keep, complete, patchAnswer } = useAnswers();
  const current = useRef<ConversationClient | null>(null);
  const draft = useRef<Take | null>(null);
  const lastPrompt = useRef<Prompt | null>(null);
  const pending = useRef(false);

  useEffect(
    () => () => {
      const client = current.current;
      current.current = null;
      if (client) void client.close().catch(errorText);
    },
    [],
  );

  async function close(quit = false) {
    const active = current.current;
    await active?.close();
    await audio.clear(quit);
    current.current = null;

    draft.current = null;
    pending.current = false;
    await changeView(() => {
      show({ kind: "setup" });
      select(undefined);
      keep([]);
      onExit(!!session);
    });
  }

  async function end(destination: "setup" | "review" | "feedback") {
    const active = current.current;
    let feedback: Feedback | undefined;
    // A new partner can have earlier answers in Review but no completed exchange of its own.
    if (
      destination === "feedback" &&
      active &&
      phase.kind === "ready" &&
      phase.followUp &&
      navigator.onLine
    ) {
      if (pending.current) return;
      pending.current = true;
      show({ kind: "feedback" });
      feedback = await assess(active, answers.at(-1));
      if (current.current !== active) return;
      if (feedback && !("error" in feedback)) {
        keep((list) => reviewed(list, active.observations, active.spokenLanguage));
      }
    }
    current.current = null;
    show({ kind: "closing" });
    try {
      await active?.close();
      pending.current = false;
      await changeView(() => {
        show(destination === "setup" ? { kind: "setup" } : { kind: "review", feedback });
      });
    } catch (error) {
      pending.current = false;
      current.current = active;
      show({ kind: "failed", error: explain(error) });
    }
  }

  async function ask(client: ConversationClient, response?: Submission) {
    if (current.current !== client || pending.current) return;
    const turn: Turn = response
      ? { kind: "audio", id: response.answer.take.id }
      : { kind: "opening" };
    draft.current = null;
    lastPrompt.current = null;
    pending.current = true;
    show({ kind: "partner", line: "", speaking: false, opening: !response });
    try {
      if (response) {
        const oldest = answers.length >= 6 ? answers[0]?.answer.take : null;
        const { model, difficulty } = client.setup;
        keep((list) =>
          appendTurn(list, {
            prompt: response.prompt.line,
            scene: session?.scene,
            answer: { ...response.answer, followUp: response.prompt.followUp },
            model,
            difficulty,
            language: "Unknown",
            mode: "natural",
          }),
        );
        if (oldest) await audio.discard(oldest.id);
        if (current.current !== client) return;
      }
      if (navigator.onLine === false) {
        show({
          kind: "failed",
          error: copy.reconnectReply,
        });
        return;
      }
      const reply = await client.reply(turn, (event) => {
        if (current.current !== client) return;
        show((previous) =>
          previous.kind !== "partner"
            ? previous
            : event.kind === "audio"
              ? { ...previous, speaking: true }
              : { ...previous, line: event.text },
        );
      });
      if (current.current !== client || !reply) return;
      if (response) {
        const { take } = response.answer;
        const segments = reply.segments ?? [];
        const text = segments.map((s) => s.text).join(" ");
        const answer = { ...response.answer, segments, text, frames: reply.frames };
        patchAnswer(
          take.id,
          {
            segments,
            text,
            frames: reply.frames,
            moments: checkpoints(answer),
            message: text ? undefined : review[language].unrecognized,
          },
          true,
        );
        complete(take.id);
      }
      lastPrompt.current = {
        kind: "ready",
        line: reply.text,
        followUp: turn.kind !== "opening",
      };
      show(lastPrompt.current);
    } catch (error) {
      if (current.current !== client) return;
      if (!response && handleRejection(error, client.setup.revision)) return void end("setup");
      show({ kind: "failed", error: explain(error) });
    } finally {
      if (current.current === client) pending.current = false;
    }
  }

  function start(config: Setup, draft: Scene) {
    if (current.current) return;
    const scene = { listener: draft.listener.trim(), situation: draft.situation.trim() };
    const client = new ConversationClient(config, scene);
    client.onDisconnect = (cause) => {
      if (current.current === client) show({ kind: "failed", error: explain(cause) });
    };
    current.current = client;
    select({ client, scene });
    void ask(client);
  }

  async function release(prompt: Prompt, take: Take, error?: string) {
    if (draft.current !== take) return;
    const client = current.current;
    draft.current = null;
    void client?.stopListening();
    try {
      await audio.discard(take.id);
      if (current.current === client) show({ ...prompt, error });
    } catch (cause) {
      if (current.current === client) show({ kind: "failed", error: explain(cause) });
    }
  }

  async function recorded(take: Take) {
    const client = current.current;
    // Another answer can arrive before React paints the previous reply.
    const prompt = lastPrompt.current;
    if (!client || !prompt || pending.current) return audio.discard(take.id);
    const failure = copy.liveIssue;
    draft.current = take;
    const active = () => current.current === client && draft.current === take;
    show({ kind: "checking", prompt });
    try {
      const delivery = await audio.delivery(take.id);
      if (!active()) return;
      if (take.interrupted || delivery.signal !== "usable") {
        const error = delivery.signal === "usable" ? quality.interrupted : quality[delivery.signal];
        return release(prompt, take, failure(error));
      }
      const answer = recordedAnswer(take, delivery);
      return ask(client, { answer, prompt });
    } catch (error) {
      if (active()) await release(prompt, take, failure(explain(error)));
    }
  }

  return {
    phase,
    expire: () => {
      if (phase.kind !== "ready" || pending.current) return;
      void current.current?.close().catch(errorText);
      show({ kind: "failed", error: copy.expired, unsent: true });
    },
    client: session?.client,
    answers,
    patchAnswer,
    start,
    recorded,
    end,
    close,
  };
}
