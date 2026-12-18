import { Volume2 } from "lucide-react";
import { type KeyboardEvent, useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import { explain } from "../desktop";
import { format } from "../i18n/format";
import { useNotice } from "../ui/Notices";
import { ReadAloud, stopSpeaking } from "../ui/ReadAloud";
import { prepareVoice } from "../ui/voices";
import { ConversationClient, type Reply, type Setup } from "./api";
import { names, type Provider, providers } from "./partners";

type Result =
  | { phase: "confirm" }
  | { phase: "checking" | "waiting" | "speaking" }
  | { phase: "failed"; message: string }
  | { phase: "done"; reply: Reply; elapsed: number };

type Trial = { controller: AbortController; client?: ConversationClient };

type Props = { setup: Setup; voice: string | null; provider: Provider };

export function TestVoice({ setup, voice, provider }: Props) {
  const notice = useNotice();
  const id = useId();
  const current = useRef<Trial | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [state, set] = useState<Result>();
  const active =
    state?.phase === "checking" || state?.phase === "waiting" || state?.phase === "speaking";
  const open = !!state;

  useLayoutEffect(() => {
    if (open) cancel.current?.focus();
  }, [open]);

  const reset = useCallback(() => {
    const existing = current.current;
    current.current = null;
    existing?.controller.abort();
    if (existing?.client)
      void existing.client
        .close()
        .catch((error) => notice({ error: true, message: explain(error) }));
    set(undefined);
  }, [notice]);
  useLayoutEffect(() => reset, [reset]);

  function stop() {
    reset();
    trigger.current?.focus();
  }

  function handleEscape(event: KeyboardEvent) {
    if (!open || event.key !== "Escape" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (!event.repeat) stop();
  }

  async function run() {
    if (current.current) return;
    cancel.current?.focus();
    stopSpeaking();
    const trial: Trial = { controller: new AbortController() };
    current.current = trial;
    try {
      if (setup.voice === "system") {
        set({ phase: "checking" });
        const local = await prepareVoice(window.speechSynthesis, voice, trial.controller.signal);
        if (current.current !== trial) return;
        if (!local) {
          set({
            phase: "failed",
            message: "Install an English voice first. Nothing sent.",
          });
          return;
        }
      }
      const started = performance.now();
      trial.client = new ConversationClient(setup, null);
      let first: number | undefined;
      set({ phase: "waiting" });
      const reply = await trial.client.reply({ kind: "opening" }, (event) => {
        if (event.kind === "audio") {
          first = performance.now();
          set({ phase: "speaking" });
        }
      });
      if (current.current !== trial || !reply) return;
      if (setup.voice !== "system" && first === undefined) {
        set({
          phase: "failed",
          message: "The partner sent text without audio. Try another sample.",
        });
        return;
      }
      set({ phase: "done", reply, elapsed: (first ?? performance.now()) - started });
    } catch (error) {
      if (current.current === trial) set({ phase: "failed", message: explain(error) });
    } finally {
      if (current.current === trial) current.current = null;
    }
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="secondary"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onKeyDown={handleEscape}
        onClick={() => (open ? stop() : set({ phase: "confirm" }))}
      >
        <Volume2 /> Test voice
      </button>
      {state && (
        <section
          id={id}
          className="voice-test"
          aria-label={`Test ${providers[provider]}`}
          onKeyDown={handleEscape}
        >
          <p>
            <bdi>{names[setup.model]}</bdi> will ask about a fictional appointment. Your microphone
            stays off. The sample may incur API charges.
          </p>
          {state.phase === "checking" && <p role="status">Checking for an English voice…</p>}
          {(state.phase === "waiting" || state.phase === "speaking") && (
            <p role="status">
              {state.phase === "speaking" ? "Playing sample…" : "Waiting for the partner…"}
            </p>
          )}
          {state.phase === "failed" && <p role="alert">{state.message}</p>}
          {state.phase === "done" && (
            <>
              <p role="status">
                Reply received in {format.decimal(state.elapsed / 1000)} s.
                {state.reply.costUsd !== null && (
                  <>
                    {" "}
                    Estimated cost <bdi>US${format.dollars(state.reply.costUsd)}</bdi>.
                  </>
                )}
              </p>
              <p dir="auto">{state.reply.text}</p>
              {setup.voice === "system" && (
                <ReadAloud automatic voice={voice} rate={setup.speed} text={state.reply.text} />
              )}
            </>
          )}
          <div className="actions">
            <button ref={cancel} type="button" className="secondary" onClick={stop}>
              {active ? "Stop test" : state.phase === "done" ? "Close sample" : "Cancel"}
            </button>
            {!active && state.phase !== "done" && (
              <button type="button" className="primary" onClick={run}>
                Run paid test
              </button>
            )}
          </div>
        </section>
      )}
    </>
  );
}
