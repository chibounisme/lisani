import { invoke } from "@tauri-apps/api/core";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { audio, type Delivery, explain, type Meter, type Segment, type Take } from "../desktop";
import { type Answer, quality } from "../practice/useAnswers";
import type { Preferences } from "../preferences";
import { refreshEnglishModel } from "../settings/englishDownload";
import { useNotice } from "../ui/Notices";
import { stopSpeaking } from "../ui/ReadAloud";
import { insertion } from "./useShortcut";

export type Pending = { id: number; answer: Answer; until: number };
export type Request = ({ source: "toggle" | "hold" } | { source: "review"; last: Pending }) & {
  command?: "stop" | "cancel" | "interrupted" | "quit";
};
type Result = {
  delivery: Delivery;
  segments: Segment[];
  transcriptionFailed: boolean;
  inserted: boolean;
  partial: boolean;
  rex: boolean;
};
type Phase = "opening" | "recording" | "finishing" | "result" | "error";
export type Props = {
  request: Request;
  settings: Preferences;
  onExit: (keep?: Pending) => void;
  showModel: () => void;
};

function display(phase: Phase, meter?: Meter) {
  void invoke("dictation_frame", {
    phase,
    levels: meter?.levels ?? [],
    clipping: meter?.clipping ?? false,
  }).catch(() => {});
}

function recovery(
  { partial, rex, delivery, transcriptionFailed }: Result,
  answer: Answer,
  insert: boolean,
) {
  let reason = "";
  if (transcriptionFailed) reason = "Lisani couldn’t transcribe this recording.";
  else if (delivery.signal === "interrupted" && !answer.take)
    reason = "Recording was interrupted. Check your microphone and try again.";
  else if (delivery.signal !== "usable") reason = quality[delivery.signal];
  else if (!answer.text) reason = "No words came through. Check your microphone or try again.";
  if (partial)
    return reason
      ? `${reason} Check the original field for words already inserted.`
      : "Some words may already be in the original field. Check it before copying.";
  if (reason) return reason;
  if (rex) return "Check Automation access for Rex and keep the same local Codex pane focused.";
  return insert ? "Lisani couldn’t verify the original field. Check it before copying." : "";
}

export function useDictation({ request, settings, onExit, showModel }: Props) {
  const notify = useNotice();
  const [phase, setPhase] = useState<Phase>("opening");
  const [answer, setAnswer] = useState<Answer>();
  const [message, report] = useState("");
  const guard = useRef<{
    started: boolean;
    closed: boolean;
    stopping: boolean;
    opening?: Promise<unknown>;
  }>({ started: false, closed: false, stopping: false });
  const run = guard.current;
  const { insert, live } = insertion(settings);

  async function release(quit = false) {
    if (run.opening) {
      await run.opening.then(
        () => audio.clear(quit),
        () => undefined,
      );
      run.opening = undefined;
    } else if (quit) await audio.clear(true);
    else await invoke("dismiss_indicator", { reveal: false });
  }
  async function close(quit = false) {
    if (run.closed) return;
    run.closed = true;
    try {
      await release(quit);
      onExit();
      if (request.command === "interrupted")
        notify({
          id: "dictation",
          error: true,
          message: live
            ? "Dictation stopped unexpectedly. Check the original field before trying again."
            : "Dictation stopped unexpectedly. Try again.",
        });
    } catch (e) {
      run.closed = false;
      report(explain(e));
      setPhase("error");
    }
  }
  async function fail(error: unknown) {
    if (run.closed) return;
    try {
      await release();
      if (run.closed) return;
      await invoke("dismiss_indicator", { reveal: true });
      report(explain(error));
    } catch (e) {
      report(explain(e));
    }
    if (!run.closed) setPhase("error");
  }

  async function start() {
    if (run.started || run.closed) return;
    run.started = true;
    stopSpeaking();
    try {
      if (request.source === "review") {
        const { id, answer } = request.last;
        const opening = invoke<Take>("open_dictation_review", { id });
        run.opening = opening;
        const take = await opening;
        if (run.closed) return;
        setAnswer({ ...answer, take });
        setPhase("result");
        return;
      }
      const status = await refreshEnglishModel();
      if (run.closed) return;
      if (status !== "installed") {
        await invoke("dismiss_indicator", { reveal: true });
        if (!run.closed) showModel();
        return;
      }
      run.opening = audio.begin();
      await run.opening;
      if (run.closed) return;
      const { theme, largeText } = settings;
      await invoke("prepare_dictation", { insert, live, appearance: { theme, largeText } });
      if (run.closed) return;
      await audio.start(settings.device);
      if (run.closed) return;
      notify({ id: "dictation", message: "" });
      setPhase("recording");
      display("recording");
    } catch (error) {
      await fail(error);
    }
  }

  async function stop() {
    if (run.stopping || run.closed || phase !== "recording") return;
    run.stopping = true;
    setPhase("finishing");
    display("finishing");
    let wroteText = false;
    try {
      const take = await audio.finish();
      if (run.closed) return;
      const id = take.id;
      const result = await invoke<Result>("transcribe_dictation", { id });
      if (run.closed) return;
      const { delivery, segments, inserted, partial } = result;
      const text = segments.map((s) => s.text).join(" ");
      const answer: Answer = {
        take: null,
        text,
        segments,
        pending: false,
        signal: delivery.signal,
        delivery: delivery.signal === "usable" ? delivery : undefined,
      };
      if (inserted && !partial) {
        if (!settings.reviewDictation) return await close();
        wroteText = true;
        await invoke("dismiss_indicator", { reveal: false });
        if (run.closed) return;
        const until = Date.now() + 120000;
        await invoke("keep_dictation_review", { id });
        if (run.closed) return;
        run.opening = undefined;
        onExit({ id, answer, until });
        return;
      }
      if (settings.reviewDictation) answer.take = take;
      else await audio.discard(id);
      if (run.closed) return;
      await invoke("dismiss_indicator", { reveal: true });
      if (run.closed) return;
      setAnswer(answer);
      report(recovery(result, answer, insert));
      setPhase("result");
    } catch (error) {
      await fail(
        wroteText ? "Text inserted. Lisani couldn’t keep this recording for review." : error,
      );
    }
  }

  const begin = useEffectEvent(() => void start());
  const finish = useEffectEvent(() => void stop());
  const cancel = useEffectEvent((quit: boolean) => void close(quit));
  useEffect(() => {
    if (!request.command) begin();
    else if (request.command === "stop") {
      if (phase === "recording") finish();
      else if (phase === "opening") cancel(false);
    } else cancel(request.command === "quit");
  }, [request.command, phase]);

  return {
    phase,
    answer,
    message,
    live,
    stop,
    close: () => close(),
    frame: (meter: Meter) => display("recording", meter),
    change: (patch: Partial<Answer>) =>
      setAnswer((previous) => previous && { ...previous, ...patch }),
  };
}
