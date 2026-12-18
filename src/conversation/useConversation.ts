import { useEffect, useRef, useState } from "react";
import { audio, explain, type Take } from "../desktop";
import { type Answer, quality } from "../practice/useAnswers";
import { stopSpeaking } from "../ui/ReadAloud";
import { ConversationClient, replyIssue, type Scene, type Setup, type Turn } from "./api";
import { usesText } from "./partners";
import { description } from "./scenes";

type Prompt = {
  kind: "ready";
  line: string;
  followUp: boolean;
  auto: boolean;
  error?: string;
};
type Phase =
  | { kind: "setup" }
  | { kind: "partner"; line: string; speaking: boolean }
  | Prompt
  | { kind: "checking"; prompt: Prompt; take: Take }
  | { kind: "edit"; prompt: Prompt; answer: Answer; note?: string }
  | { kind: "failed"; error: string; unsent?: boolean }
  | { kind: "closing" }
  | { kind: "review" };

export type Response = {
  answer: Answer;
  prompt: string;
  goal: string;
  english: boolean;
  coaching: boolean;
};
const typed: Answer = { take: null, pending: false, text: "", segments: [] };

export function useConversation() {
  const [phase, show] = useState<Phase>({ kind: "setup" });
  const [session, select] = useState<{ setup: Setup; goal: string }>();
  const [answers, keep] = useState<Response[]>([]);
  const [cost, charge] = useState<number | null>(0);
  const current = useRef<ConversationClient | null>(null);
  const checking = useRef<Take | null>(null);
  const pending = useRef(false);

  useEffect(
    () => () => {
      const client = current.current;
      current.current = null;
      if (client) void client.close().catch(explain);
      stopSpeaking();
    },
    [],
  );

  async function close(quit = false) {
    stopSpeaking();
    await audio.clear(quit);
    const active = current.current;
    current.current = null;
    if (active) void active.close().catch(explain);
    checking.current = null;
    pending.current = false;
    show({ kind: "setup" });
    select(undefined);
    keep([]);
    charge(0);
  }

  async function end(destination: "setup" | "review" | (() => void)) {
    stopSpeaking();
    const active = current.current;
    current.current = null;
    show({ kind: "closing" });
    try {
      await active?.close();
      pending.current = false;
      if (typeof destination === "function") destination();
      else show({ kind: destination });
    } catch (error) {
      pending.current = false;
      current.current = active;
      show({ kind: "failed", error: explain(error) });
    }
  }

  async function ask(
    client: ConversationClient,
    turn: Turn,
    response?: { answer: Answer; prompt: Prompt },
  ) {
    if (current.current !== client || pending.current) return;
    pending.current = true;
    stopSpeaking();
    show({ kind: "partner", line: "", speaking: false });
    try {
      if (response) {
        const oldest = answers.length >= 6 ? answers[0]?.answer.take : null;
        keep([
          ...answers.slice(-5),
          {
            prompt: response.prompt.line,
            goal: session?.goal ?? "",
            answer: { ...response.answer, followUp: response.prompt.followUp },
            english: client.setup.language === "English",
            coaching: client.setup.model.startsWith("gpt-"),
          },
        ]);
        if (oldest) await audio.discard(oldest.id);
        if (current.current !== client) return;
      }
      if (navigator.onLine === false) {
        show({ kind: "failed", error: "You’re offline. Nothing sent.", unsent: true });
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
      const price = reply.costUsd;
      charge((value) => (value === null || price === null ? null : value + price));
      show({
        kind: "ready",
        line:
          reply.text ||
          (client.setup.model === "gemini-4-live" ? "Continue when you’re ready" : ""),
        followUp: turn.kind !== "opening",
        auto: client.setup.voice === "system",
      });
    } catch (error) {
      if (current.current === client) show({ kind: "failed", error: explain(error) });
    } finally {
      if (current.current === client) pending.current = false;
    }
  }

  function start(config: Setup, scene: Scene) {
    if (current.current) return;
    const client = new ConversationClient(config, description(scene));
    current.current = client;
    select({ setup: config, goal: scene.goal.trim() });
    charge(0);
    void ask(client, { kind: "opening" });
  }

  function mute() {
    if (phase.kind === "ready" && phase.auto) show({ ...phase, auto: false });
  }

  async function release(prompt: Prompt, take: Take | null, error?: string) {
    const client = current.current;
    checking.current = null;
    try {
      if (take) await audio.discard(take.id);
      if (current.current === client) show({ ...prompt, error });
    } catch (cause) {
      if (current.current === client) show({ kind: "failed", error: explain(cause) });
    }
  }

  async function discard() {
    if (phase.kind !== "checking" || checking.current !== phase.take) return;
    await release(phase.prompt, phase.take);
  }

  async function recorded(take: Take) {
    const client = current.current;
    if (!client || phase.kind !== "ready") return;
    const prompt = { ...phase, auto: false, error: undefined };
    checking.current = take;
    const active = () => current.current === client && checking.current === take;
    show({ kind: "checking", prompt, take });
    try {
      const delivery = await audio.delivery(take.id);
      if (!active()) return;
      if (take.interrupted || delivery.signal !== "usable") {
        const error = delivery.signal === "usable" ? quality.interrupted : quality[delivery.signal];
        return release(prompt, take, `${error} Nothing sent.`);
      }
      const answer: Answer = { ...typed, take, delivery, signal: delivery.signal };
      if (!usesText(client.setup.model)) {
        checking.current = null;
        await ask(client, { kind: "audio", id: take.id }, { answer, prompt });
        return;
      }
      try {
        const segments = await audio.transcript(take.id);
        if (!active()) return;
        const text = segments
          .map((s) => s.text)
          .join(" ")
          .trim();
        show({
          kind: "edit",
          prompt,
          answer: { ...answer, segments, text },
          note: text ? undefined : "Couldn’t make out the words. Type them or record again.",
        });
      } catch (error) {
        if (active()) show({ kind: "edit", prompt, answer, note: explain(error) });
      }
    } catch (error) {
      if (active()) await release(prompt, take, explain(error));
    } finally {
      if (checking.current === take) checking.current = null;
    }
  }

  function type() {
    if (phase.kind === "ready") {
      stopSpeaking();
      show({ kind: "edit", prompt: { ...phase, auto: false }, answer: typed });
    }
  }

  async function edit(text?: string) {
    const client = current.current;
    if (!client || phase.kind !== "edit") return;
    const { answer, prompt } = phase;
    if (text === undefined) return release(prompt, answer.take);
    if (!text.trim() || replyIssue(text)) return;
    const approved: Answer =
      text === answer.text ? answer : { ...answer, text, source: "speaker", segments: [] };
    await ask(client, { kind: "text", text }, { answer: approved, prompt });
  }

  return {
    phase,
    setup: session?.setup,
    answers,
    cost,
    start,
    recorded,
    type,
    edit,
    discard,
    end,
    close,
    mute,
  };
}
