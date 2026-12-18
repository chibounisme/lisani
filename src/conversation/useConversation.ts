import { useEffect, useRef, useState } from "react";
import { audio, explain, type Take } from "../desktop";
import { type Answer, quality, useAnswers } from "../practice/useAnswers";
import { changeView } from "../ui/changeView";
import { stopSpeaking } from "../ui/ReadAloud";
import { ConversationClient, type Scene, type Setup, type Turn, transcriptIssue } from "./api";
import { appendTurn, assess, type Feedback } from "./benchmark";
import { type Partner, usesTranscript } from "./partners";
import { description } from "./scenes";

type Prompt = {
  kind: "ready";
  line: string;
  followUp: boolean;
  auto: boolean;
  error?: string;
};
type Submission = { prompt: Prompt; answer: Answer; mode: Partner["mode"] };
type Phase =
  | { kind: "setup" }
  | { kind: "partner"; line: string; speaking: boolean }
  | Prompt
  | { kind: "checking"; prompt: Prompt; take: Take }
  | ({ kind: "confirm" } & Submission)
  | { kind: "failed"; error: string; unsent?: boolean }
  | { kind: "closing" }
  | { kind: "feedback" }
  | { kind: "review"; feedback?: Feedback };

export function useConversation(onExit: () => void) {
  const [phase, show] = useState<Phase>({ kind: "setup" });
  const [session, select] = useState<{ setup: Setup; goal: string }>();
  const { responses: answers, keep, complete, patchAnswer, transcribe } = useAnswers();
  const current = useRef<ConversationClient | null>(null);
  const draft = useRef<Take | null>(null);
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
    draft.current = null;
    pending.current = false;
    await changeView(() => {
      show({ kind: "setup" });
      select(undefined);
      keep([]);
      onExit();
    });
  }

  async function end(destination: "setup" | "review" | (() => void)) {
    stopSpeaking();
    const active = current.current;
    let feedback: Feedback | undefined;
    // A new partner can have earlier answers in Review but no completed exchange of its own.
    if (
      destination === "review" &&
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
    }
    current.current = null;
    show({ kind: "closing" });
    try {
      await active?.close();
      pending.current = false;
      await changeView(() => {
        if (typeof destination === "function") destination();
        else show(destination === "review" ? { kind: "review", feedback } : { kind: "setup" });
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
    pending.current = true;
    stopSpeaking();
    show({ kind: "partner", line: "", speaking: false });
    try {
      if (response) {
        const oldest = answers.length >= 6 ? answers[0]?.answer.take : null;
        const { model, difficulty, language } = client.setup;
        keep((list) =>
          appendTurn(list, {
            prompt: response.prompt.line,
            goal: session?.goal ?? "",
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
      if (response) complete(response.answer.take.id);
      show({
        kind: "ready",
        line: reply.text,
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
    void ask(client);
  }

  function mute() {
    if (phase.kind === "ready" && phase.auto) show({ ...phase, auto: false });
  }

  async function release(prompt: Prompt, take: Take, error?: string) {
    if (draft.current !== take) return;
    const client = current.current;
    draft.current = null;
    try {
      await audio.discard(take.id);
      const resume = () => {
        if (current.current === client) show({ ...prompt, error });
      };
      if (phase.kind === "confirm") changeView(resume);
      else resume();
    } catch (cause) {
      if (current.current === client) show({ kind: "failed", error: explain(cause) });
    }
  }

  async function discard() {
    if (phase.kind === "checking") await release(phase.prompt, phase.take);
    if (phase.kind === "confirm") await release(phase.prompt, phase.answer.take);
  }

  function confirm() {
    const client = current.current;
    if (client && phase.kind === "confirm" && draft.current === phase.answer.take)
      void ask(client, phase);
  }

  async function recorded(take: Take, mode: Partner["mode"]) {
    const client = current.current;
    if (!client || phase.kind !== "ready") return;
    const prompt = { ...phase, auto: false, error: undefined };
    draft.current = take;
    const active = () => current.current === client && draft.current === take;
    show({ kind: "checking", prompt, take });
    try {
      const delivery = await audio.delivery(take.id);
      if (!active()) return;
      if (take.interrupted || delivery.signal !== "usable") {
        const error = delivery.signal === "usable" ? quality.interrupted : quality[delivery.signal];
        return release(prompt, take, `${error} Nothing sent.`);
      }
      const answer: Answer = {
        take,
        delivery,
        signal: delivery.signal,
        pending: false,
        text: "",
        segments: [],
      };
      if (!usesTranscript(client.setup.model)) return ask(client, { answer, prompt, mode });
      const segments = await audio.transcript(take.id);
      if (!active()) return;
      const text = segments.map((s) => s.text).join(" ");
      const issue = transcriptIssue(text);
      if (issue) return release(prompt, take, `${issue} Nothing sent.`);
      changeView(() => {
        if (active())
          show({ kind: "confirm", mode, prompt, answer: { ...answer, segments, text } });
      });
    } catch (error) {
      if (active()) await release(prompt, take, `${explain(error)} Nothing sent.`);
    }
  }

  return {
    phase,
    setup: session?.setup,
    answers,
    patchAnswer,
    transcribe,
    start,
    recorded,
    confirm,
    discard,
    end,
    close,
    mute,
  };
}
