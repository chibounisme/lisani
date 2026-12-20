import { useEffect, useRef, useState } from "react";
import { audio, explain as errorText, type Take } from "../desktop";
import { callMessages } from "../i18n/conversation";
import { review } from "../i18n/review";
import { useI18n } from "../i18n/useI18n";
import { checkpoints, reviewed } from "../live/checkpoints";
import { type Answer, recordedAnswer, useAnswers } from "../practice/useAnswers";
import { changeView } from "../ui/changeView";
import { ConversationClient, type Scene, type Setup, type Turn } from "./api";
import { appendTurn, assess, type Feedback } from "./benchmark";
import type { Partner } from "./partners";

type Prompt = {
  kind: "ready";
  line: string;
  followUp: boolean;
  error?: string;
};
type Submission = { prompt: Prompt; answer: Answer; mode: Partner["mode"] };
type Phase =
  | { kind: "setup" }
  | { kind: "partner"; line: string; speaking: boolean; input?: boolean }
  | Prompt
  | { kind: "checking"; prompt: Prompt; take: Take }
  | { kind: "failed"; error: string; unsent?: boolean }
  | { kind: "closing" }
  | { kind: "feedback" }
  | { kind: "review"; feedback?: Feedback };

export function useConversation(onExit: (started: boolean) => void) {
  const { language, explain } = useI18n();
  const copy = callMessages[language];
  const { quality } = review[language];
  const [phase, show] = useState<Phase>({ kind: "setup" });
  const [session, select] = useState<{ client: ConversationClient; scene: Scene }>();
  const { responses: answers, keep, complete, patchAnswer } = useAnswers();
  const current = useRef<ConversationClient | null>(null);
  const draft = useRef<Take | null>(null);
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

  async function end(destination: "setup" | "review" | "feedback" | (() => void)) {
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
      if (active.observations.length) {
        keep((list) => reviewed(list, active.observations));
      }
    }
    current.current = null;
    show({ kind: "closing" });
    try {
      await active?.close();
      pending.current = false;
      await changeView(() => {
        if (typeof destination === "function") destination();
        else show(destination === "setup" ? { kind: "setup" } : { kind: "review", feedback });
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
      ? { kind: "audio", id: response.answer.take.id, live: client.setup.live }
      : { kind: "opening" };
    draft.current = null;
    pending.current = true;
    show({ kind: "partner", line: "", speaking: false });
    try {
      if (response) {
        const oldest = answers.length >= 6 ? answers[0]?.answer.take : null;
        const { model, difficulty, language } = client.setup;
        keep((list) =>
          appendTurn(list, {
            prompt: response.prompt.line,
            scene: session?.scene,
            answer: { ...response.answer, followUp: response.prompt.followUp },
            model,
            difficulty,
            language,
            mode: response.mode,
          }),
        );
        if (oldest) await audio.discard(oldest.id);
        if (current.current !== client) return;
      }
      if (navigator.onLine === false) {
        show({
          kind: "failed",
          error: client.setup.live ? copy.reconnectReply : copy.offline,
          unsent: !client.setup.live,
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
              : { ...previous, line: event.text, input: event.kind === "input" },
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
      show({
        kind: "ready",
        line: reply.text,
        followUp: turn.kind !== "opening",
      });
    } catch (error) {
      if (current.current === client) show({ kind: "failed", error: explain(error) });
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
    if (client?.setup.live) client.stopListening();
    try {
      await audio.discard(take.id);
      if (current.current === client) show({ ...prompt, error });
    } catch (cause) {
      if (current.current === client) show({ kind: "failed", error: explain(cause) });
    }
  }

  async function discard() {
    if (phase.kind === "checking") await release(phase.prompt, phase.take);
  }

  async function recorded(take: Take, mode: Partner["mode"]) {
    const client = current.current;
    if (!client || phase.kind !== "ready") return;
    const failure = client.setup.live ? copy.liveIssue : copy.unsent;
    const prompt = { ...phase, error: undefined };
    draft.current = take;
    const active = () => current.current === client && draft.current === take;
    show({ kind: "checking", prompt, take });
    try {
      const delivery = await audio.delivery(take.id);
      if (!active()) return;
      if (take.interrupted || delivery.signal !== "usable") {
        const error = delivery.signal === "usable" ? quality.interrupted : quality[delivery.signal];
        return release(prompt, take, failure(error));
      }
      const answer = recordedAnswer(take, delivery);
      return ask(client, { answer, prompt, mode });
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
    setup: session?.client.setup,
    client: session?.client,
    answers,
    patchAnswer,
    start,
    recorded,
    discard,
    end,
    close,
  };
}
