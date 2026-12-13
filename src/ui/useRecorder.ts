import { useEffect, useEffectEvent, useRef, useState } from "react";
import { audio, explain, type Take } from "../desktop";
import { mac } from "../platform";
import { stopSpeaking } from "./ReadAloud";
import {
  Capture,
  type End,
  interruptedMessage,
  limitMessage,
  type Pause,
  type Phase,
  type Turn,
  unusableTurn,
} from "./turn";

function focused() {
  return !document.hidden && document.hasFocus();
}

export function useRecorder(
  device: string | null,
  onActive: (active: boolean) => void,
  onTake: (take: Take) => void,
  turn?: Turn,
) {
  const current = useRef<Capture | null>(null);
  const opening = useRef<Promise<string> | null>(null);
  const [phase, setPhase] = useState<Phase | "ready">("ready");
  const [input, setInput] = useState<{ name: string; pause: Pause }>();
  const [failure, setFailure] = useState<{ device: string | null; message: string }>();

  function idle(run: Capture, message?: string) {
    if (run !== current.current) return;
    current.current = null;
    opening.current = null;
    setPhase("ready");
    setFailure(message ? { device, message } : undefined);
    onActive(false);
  }

  async function begin(held: boolean) {
    if (current.current) return;
    const run = new Capture(held);
    current.current = run;
    onActive(true);
    stopSpeaking();
    setPhase("opening");
    try {
      opening.current = audio.start(device);
      const name = await opening.current;
      if (current.current !== run) return;
      if (turn && !focused()) void end("blur");
      if (!run.opened()) return;
      setInput({ name, pause: run.pause });
      setPhase("recording");
    } catch (error) {
      if (run.phase !== "discarding") idle(run, explain(error));
    }
  }

  async function end(reason: End) {
    const run = current.current;
    if (!run) return;
    const pending = run.phase === "opening" ? opening.current : null;
    const automatic = reason === "pause" || reason === "release";
    const next = run.stop(automatic && !focused() ? "blur" : reason);
    setPhase(run.phase);
    if (!next) return;
    try {
      if (next === "discarding") {
        try {
          await audio.cancel();
        } catch (error) {
          // A shortcut release can reach the host before the start request.
          if (!pending) throw error;
          await pending;
          if (current.current !== run) return;
          await audio.cancel();
        }
        idle(
          run,
          reason === "limit"
            ? limitMessage
            : reason === "interrupt"
              ? interruptedMessage
              : undefined,
        );
        return;
      }
      const take = await audio.finish();
      if (automatic && !focused()) run.stop("blur");
      const issue = turn && unusableTurn(take);
      if (run !== current.current || run.phase === "discarding" || issue) {
        await audio.discard(take.id);
      } else {
        onTake(take);
      }
      idle(run, issue);
    } catch (error) {
      idle(run, explain(error));
    }
  }

  function toggle() {
    if (current.current) void end("finish");
    else void begin(false);
  }

  const shortcut = useEffectEvent(() => {
    if (turn?.mode === "hold") void begin(true);
    else toggle();
  });
  const release = useEffectEvent((reason: "release" | "blur") => void end(reason));
  const close = useEffectEvent(() => {
    if (turn) {
      void end("cancel");
      current.current = null;
    }
  });
  useEffect(() => {
    let pressed = false;
    function keydown(event: KeyboardEvent) {
      if (event.key !== "Enter" || event.isComposing || event.defaultPrevented) return;
      if (pressed && event.repeat) {
        event.preventDefault();
        return;
      }
      const modifier = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
      if (!modifier || event.shiftKey || event.altKey || document.querySelector("dialog[open]"))
        return;
      event.preventDefault();
      if (event.repeat) return;
      pressed = true;
      shortcut();
    }
    function keyup(event: KeyboardEvent) {
      if (!pressed || (event.key !== "Enter" && event.key !== (mac ? "Meta" : "Control"))) return;
      if (event.key === "Enter") pressed = false;
      release("release");
    }
    function blur() {
      pressed = false;
      release("blur");
    }
    function visibility() {
      if (document.hidden) blur();
    }
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    window.addEventListener("blur", blur);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", visibility);
      close();
    };
  }, []);

  return { phase, input, failure, setFailure, toggle, end };
}
