import { Volume2 } from "lucide-react";
import { type KeyboardEvent, useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import { explain as errorText } from "../desktop";
import { partnerMessages } from "../i18n/Partner";
import { useI18n } from "../i18n/useI18n";
import { useNotice } from "../ui/Notices";
import { ConversationClient, type Reply, type Setup } from "./api";
import { names } from "./partners";

type Result =
  | { phase: "confirm" }
  | { phase: "waiting" | "speaking" }
  | { phase: "failed"; issue: "noAudio" | { cause: unknown } }
  | { phase: "done"; reply: Reply; elapsed: number };

type Trial = { client?: ConversationClient };

type Props = { setup: Setup };

export function TestVoice({ setup }: Props) {
  const { language, actions, format, explain } = useI18n();
  const copy = partnerMessages[language];
  const notice = useNotice();
  const id = useId();
  const current = useRef<Trial | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [state, set] = useState<Result>();
  const active = state?.phase === "waiting" || state?.phase === "speaking";
  const open = !!state;

  useLayoutEffect(() => {
    if (open) cancel.current?.focus();
  }, [open]);

  const reset = useCallback(() => {
    const existing = current.current;
    current.current = null;
    if (existing?.client)
      void existing.client
        .close()
        .catch((error) => notice({ error: true, message: errorText(error) }));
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
    const trial: Trial = {};
    current.current = trial;
    try {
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
      if (first === undefined) {
        set({
          phase: "failed",
          issue: "noAudio",
        });
        return;
      }
      set({ phase: "done", reply, elapsed: (first ?? performance.now()) - started });
    } catch (error) {
      if (current.current === trial) set({ phase: "failed", issue: { cause: error } });
    } finally {
      if (current.current === trial) {
        current.current = null;
        await trial.client
          ?.close()
          .catch((error) => notice({ error: true, message: errorText(error) }));
      }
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
        <Volume2 /> {copy.test}
      </button>
      {state && (
        <section
          id={id}
          className="voice-test"
          aria-label={copy.testProvider}
          onKeyDown={handleEscape}
        >
          <p>{copy.trial(names[setup.model])}</p>
          {(state.phase === "waiting" || state.phase === "speaking") && (
            <p role="status">{state.phase === "speaking" ? copy.playing : copy.waiting}</p>
          )}
          {state.phase === "failed" && (
            <p role="alert">
              {typeof state.issue === "string" ? copy[state.issue] : explain(state.issue.cause)}
            </p>
          )}
          {state.phase === "done" && (
            <>
              <p role="status">
                {copy.received(format.decimal(state.elapsed / 1000))}
                {state.reply.costUsd !== null && (
                  <> {copy.estimate(format.dollars(state.reply.costUsd))}</>
                )}
              </p>
              <p dir="auto">{state.reply.text}</p>
            </>
          )}
          <div className="actions">
            <button ref={cancel} type="button" className="secondary" onClick={stop}>
              {active ? copy.stopTest : state.phase === "done" ? copy.close : actions.cancel}
            </button>
            {!active && state.phase !== "done" && (
              <button type="button" className="primary" onClick={run}>
                {copy.run}
              </button>
            )}
          </div>
        </section>
      )}
    </>
  );
}
