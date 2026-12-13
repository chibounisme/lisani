import { invoke } from "@tauri-apps/api/core";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { audio, type Delivery, explain, type Meter, type Segment } from "../desktop";
import { mac } from "../platform";
import { type Answer, quality } from "../practice/useAnswers";
import type { Preferences } from "../preferences";
import { stopSpeaking } from "../ui/ReadAloud";

export type Request = {
  source: "test" | "manual" | "toggle" | "hold";
  command?: "stop" | "cancel" | "quit";
};

type Result = {
  delivery: Delivery;
  segments: Segment[];
  inserted: boolean;
  rex: boolean;
  partial: boolean;
};
type Phase = "ready" | "opening" | "recording" | "finishing" | "model" | "result" | "error";

function display(phase: string, meter?: Meter, words = "") {
  void invoke("dictation_frame", {
    phase,
    levels: meter?.levels ?? [],
    clipping: meter?.clipping ?? false,
    words: Array.from(words.slice(-300)).slice(-150).join(""),
  }).catch(() => {});
}

export function useDictation(request: Request, settings: Preferences, onExit: () => void) {
  const [phase, setPhase] = useState<Phase>("ready");
  const [device, setDevice] = useState("");
  const [answer, setAnswer] = useState<Answer>();
  const [message, report] = useState("");
  const guard = useRef({
    active: false,
    closed: false,
    external: request.source === "toggle" || request.source === "hold",
    stopping: false,
    insert: false,
  });
  const run = guard.current;

  async function close(quit = false) {
    if (run.closed) return;
    run.closed = true;
    try {
      if (run.active || quit) await audio.clear(quit);
      onExit();
    } catch (e) {
      run.closed = false;
      report(explain(e));
    }
  }

  async function show(result: Phase, note = "") {
    if (run.closed) return;
    if (run.external) await invoke("dismiss_indicator", { reveal: true });
    if (run.closed) return;
    report(note);
    setPhase(result);
  }

  async function fail(e: unknown) {
    if (run.closed) return;
    if (run.active) {
      try {
        await audio.clear();
        run.active = false;
      } catch {
        report("Couldn’t release the microphone. Close Lisani and try again.");
        return;
      }
    }
    await show("error", explain(e));
  }

  async function start(external = false) {
    if (run.closed || run.active) return;
    run.external = external;
    run.insert = external && mac && settings.insert;
    run.stopping = false;
    report("");
    setPhase("opening");
    stopSpeaking();
    try {
      await audio.begin();
      run.active = true;
      if (run.closed) {
        await audio.clear();
        return;
      }
      const installed = (await invoke<string>("model_status")) === "installed";
      if (run.closed) return;
      if (!installed) {
        await audio.clear();
        run.active = false;
        await show("model");
        return;
      }
      const { theme, largeText } = settings;
      await invoke("prepare_dictation", {
        external,
        insert: run.insert,
        live: run.insert && settings.liveInsertion,
        appearance: { theme, largeText },
      });
      if (run.closed) return;
      setDevice(await audio.start(settings.device));
      if (run.closed) return;
      setPhase("recording");
      if (external) display("recording");
    } catch (e) {
      await fail(e);
    }
  }

  async function stop() {
    if (phase !== "recording" || run.stopping || run.closed) return;
    run.stopping = true;
    setPhase("finishing");
    if (run.external) display("finishing");
    try {
      const take = await audio.finish();
      if (run.closed) return;
      const { delivery, segments, inserted, rex, partial } = await invoke<Result>(
        "transcribe_dictation",
        {
          id: take.id,
        },
      );
      if (run.closed) return;
      if (inserted && !partial && !settings.reviewDictation) {
        await close();
        return;
      }
      const text = segments.map((s) => s.text).join(" ");
      if (!settings.reviewDictation) await audio.discard(take.id);
      if (run.closed) return;
      setAnswer({
        take: settings.reviewDictation ? take : null,
        text,
        segments,
        pending: false,
        delivery: delivery.signal === "usable" ? delivery : undefined,
      });
      const note = partial
        ? "Some words may already be in the original field. Check it before copying."
        : delivery.signal !== "usable"
          ? quality[delivery.signal]
          : !text
            ? "No words came through. Check your microphone or try again."
            : inserted
              ? "Inserted into the original field. Check the text before sending."
              : rex
                ? "Check Automation access for Rex and keep the same local Codex pane focused."
                : run.insert
                  ? "Lisani couldn’t verify the original field. Check it before copying."
                  : "";
      await show("result", note);
    } catch (e) {
      await fail(e);
    }
  }

  const begin = useEffectEvent(() => void start(run.external));
  const started = useRef(false);
  useEffect(() => {
    if (request.source !== "test" && !request.command && !started.current) {
      started.current = true;
      begin();
    }
  }, [request.source, request.command]);

  const finish = useEffectEvent(() => void stop());
  const cancel = useEffectEvent((quit: boolean) => void close(quit));
  useEffect(() => {
    if (request.command === "cancel" || request.command === "quit")
      cancel(request.command === "quit");
    else if (request.command === "stop" && run.external) {
      if (phase === "recording") finish();
      else if (phase === "opening" || phase === "ready") cancel(false);
    }
  }, [request.command, phase, run]);

  const exit = useEffectEvent(() => void close());
  useEffect(() => {
    let timer: number;
    function reset() {
      window.clearTimeout(timer);
      if (phase === "result") timer = window.setTimeout(() => exit(), 120000);
    }
    function key(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.isComposing && !document.querySelector("dialog[open]")) {
        event.preventDefault();
        exit();
      } else reset();
    }
    reset();
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", reset);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointerdown", reset);
    };
  }, [phase]);
  return {
    phase,
    device,
    answer,
    message,
    start: () => start(),
    stop,
    close: () => close(),
    change: (patch: Partial<Answer>) =>
      setAnswer((previous) => previous && { ...previous, ...patch }),
    live: run.insert && settings.liveInsertion,
    frame: run.external
      ? (meter: Meter, words: string) => display("recording", meter, words)
      : undefined,
  };
}
