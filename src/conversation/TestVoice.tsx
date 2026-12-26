import { Volume2 } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { explain as errorText } from "../desktop";
import { partnerMessages } from "../i18n/Partner";
import { rejectedKey } from "../i18n/providerErrors";
import { useI18n } from "../i18n/useI18n";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { useNotice } from "../ui/Notices";
import { ConversationClient, type Reply, type Setup } from "./api";
import { names } from "./partners";

type Result =
  | { phase: "confirm" }
  | { phase: "waiting" | "speaking" }
  | { phase: "failed"; issue: "noAudio" | { cause: unknown } }
  | { phase: "done"; reply: Reply; elapsed: number };

type Trial = { client?: ConversationClient };

type Props = { setup: Setup; onRejected: (cause: unknown, revision?: number) => void };

export function TestVoice({ setup, onRejected }: Props) {
  const { language, actions, format, explain } = useI18n();
  const copy = partnerMessages[language];
  const notice = useNotice();
  const current = useRef<Trial | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [state, set] = useState<Result>();
  const active = state?.phase === "waiting" || state?.phase === "speaking";
  const open = !!state;
  const rejected =
    state?.phase === "failed" &&
    typeof state.issue === "object" &&
    state.issue.cause === rejectedKey;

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
    if (rejected) onRejected(rejectedKey, setup.revision);
    else trigger.current?.focus();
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
      <Button
        ref={trigger}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => set({ phase: "confirm" })}
      >
        <Volume2 /> {copy.test}
      </Button>
      {state && (
        <Dialog title={copy.testProvider} onClose={stop}>
          {state.phase !== "done" && <p>{copy.trial(names[setup.model])}</p>}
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
            <Button
              ref={cancel}
              variant={state.phase === "done" ? "primary" : "secondary"}
              onClick={stop}
            >
              {active ? copy.stopTest : state.phase === "done" ? copy.close : actions.cancel}
            </Button>
            {!active && !rejected && state.phase !== "done" && (
              <Button variant="primary" onClick={run}>
                {copy.run}
              </Button>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
