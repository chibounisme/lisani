import { Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { explain } from "../desktop";
import { format } from "../i18n/format";
import { Dialog } from "../ui/Dialog";
import { ReadAloud, stopSpeaking } from "../ui/ReadAloud";
import { prepareVoice } from "../ui/voices";
import { ConversationClient, type Reply, type Setup } from "./api";
import { names, type Provider, providers } from "./partners";
import { checkLocalVoice } from "./useLocalVoice";

type Result =
  | { phase: "confirm" }
  | { phase: "checking" | "waiting" | "speaking" }
  | { phase: "failed"; message: string }
  | { phase: "done"; reply: Reply; elapsed: number };

type Trial = { controller: AbortController; client?: ConversationClient };

export function TestVoice({
  setup,
  provider,
  voice,
}: {
  setup: Setup;
  provider: Provider;
  voice: string | null;
}) {
  const current = useRef<Trial | null>(null);
  const [state, set] = useState<Result>();
  const paid = provider !== "local";
  const active =
    state?.phase === "checking" || state?.phase === "waiting" || state?.phase === "speaking";

  function stop() {
    const existing = current.current;
    current.current = null;
    existing?.controller.abort();
    stopSpeaking();
    set(undefined);
    if (state?.phase === "failed" && setup.model === "lfm3-audio-2b") checkLocalVoice();
    if (existing?.client)
      void existing.client.close().catch((error) => {
        if (!current.current) set({ phase: "failed", message: explain(error) });
      });
  }
  useEffect(
    () => () => {
      const existing = current.current;
      current.current = null;
      existing?.controller.abort();
      if (existing?.client) void existing.client.close().catch(explain);
    },
    [],
  );

  async function run() {
    if (current.current) return;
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
            message:
              "No offline English voice found. Install one or choose another voice. Nothing sent.",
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
      <button type="button" className="secondary" onClick={() => set({ phase: "confirm" })}>
        <Volume2 /> Test voice
      </button>
      {state && (
        <Dialog title={`Test ${providers[provider]}`} onClose={stop}>
          <p>
            <bdi>{names[setup.model]}</bdi> will ask about a fictional appointment. Your microphone
            stays off.
            {paid && " This sends a sample prompt and may charge your API account."}
          </p>
          {state.phase === "checking" && (
            <p role="status">Checking for an offline English voice…</p>
          )}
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
                {paid && state.reply.costUsd !== null && (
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
            <button type="button" className="secondary" onClick={stop}>
              {active ? "Stop test" : state.phase === "done" ? "Done" : "Cancel"}
            </button>
            {!active && state.phase !== "done" && (
              <button type="button" className="primary" onClick={run}>
                {paid ? "Run paid test" : "Play sample"}
              </button>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
