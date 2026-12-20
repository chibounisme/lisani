import { useEffect, useEffectEvent, useRef, useState } from "react";
import { audio, type Take } from "../desktop";
import { recording } from "../i18n/Recording";
import { useI18n } from "../i18n/useI18n";
import { mac } from "../platform";
import { Capture, type End, type Pause, type Phase, type Turn, unusableTurn } from "./turn";

function focused() {
  return !document.hidden && document.hasFocus();
}

export function useRecorder(
  device: string | null,
  onActive: (active: boolean) => void,
  onTake: (take: Take) => void,
  turn: Turn,
  selectDevice: (device: string | null) => void,
  disabled: boolean,
) {
  const { language, explain } = useI18n();
  const copy = recording[language];
  const opening = useRef<Promise<string> | null>(null);
  const current = useRef<Capture | null>(null);
  const [phase, setPhase] = useState<Phase | "ready">("ready");
  const [input, setInput] = useState<{ name: string; pause: Pause }>();
  const [switching, setSwitching] = useState(false);
  const [failure, setFailure] = useState<{
    device: string | null;
    camera: boolean;
    message: string;
  }>();

  function idle(run: Capture, message?: string) {
    if (run !== current.current) return;
    current.current = null;
    opening.current = null;
    setSwitching(false);
    setInput(undefined);
    setPhase("ready");
    setFailure(message ? { device, camera: turn.camera, message } : undefined);
    onActive(false);
  }

  async function begin(held: boolean) {
    if (current.current || disabled) return;
    const run = new Capture(held);
    current.current = run;
    onActive(true);
    setFailure(undefined);
    setPhase("opening");
    try {
      opening.current = audio.start(device, turn.camera);
      const name = await opening.current;
      if (current.current !== run) return;
      if (!focused()) void end("blur");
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
          reason === "limit" ? copy.limit : reason === "interrupt" ? copy.interrupted : undefined,
        );
        return;
      }
      const take = await audio.finish();
      if (automatic && !focused()) run.stop("blur");
      const issue = unusableTurn(take);
      if (run !== current.current || run.phase === "discarding" || issue) {
        await audio.discard(take.id);
      } else {
        onTake(take);
      }
      idle(run, issue && copy[issue]);
    } catch (error) {
      idle(run, explain(error));
    }
  }

  function toggle() {
    if (current.current) void end("finish");
    else void begin(false);
  }

  const shortcut = useEffectEvent(() => {
    if (turn.mode === "hold") void begin(true);
    else toggle();
  });
  const release = useEffectEvent((reason: "release" | "blur") => void end(reason));
  const discard = useEffectEvent(() => void end("cancel"));
  const close = useEffectEvent(() => {
    discard();
    current.current = null;
  });

  async function choose(next: string | null) {
    const run = current.current;
    setFailure(undefined);
    if (!run) {
      selectDevice(next);
      return;
    }
    if (run.phase !== "recording" || run.changing) return;
    run.chooseMicrophone();
    run.changing = true;
    setSwitching(true);
    const active = () => run === current.current && run.phase === "recording";
    try {
      const { recordingId } = await audio.meter();
      if (!active()) return;
      const name = await audio.switchInput(recordingId, next);
      if (!active()) return;
      setInput({ name, pause: run.pause });
      selectDevice(next);
    } catch (error) {
      if (active()) setFailure({ device, camera: turn.camera, message: explain(error) });
    } finally {
      run.changing = false;
      if (active()) setSwitching(false);
    }
  }

  useEffect(() => {
    let pressed = false;
    function keydown(event: KeyboardEvent) {
      if (event.isComposing || event.defaultPrevented || document.querySelector("dialog[open]"))
        return;
      if (event.key === "Escape" && current.current) {
        event.preventDefault();
        if (!event.repeat) discard();
        return;
      }
      if (event.key !== "Enter") return;
      if (pressed && event.repeat) {
        event.preventDefault();
        return;
      }
      const modifier = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
      if (!modifier || event.shiftKey || event.altKey) return;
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
    window.addEventListener("keydown", keydown, true);
    window.addEventListener("keyup", keyup);
    window.addEventListener("blur", blur);
    window.addEventListener("offline", blur);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("keydown", keydown, true);
      window.removeEventListener("keyup", keyup);
      window.removeEventListener("blur", blur);
      window.removeEventListener("offline", blur);
      document.removeEventListener("visibilitychange", visibility);
      close();
    };
  }, []);

  return {
    phase,
    input,
    failure,
    switching,
    choose,
    toggle,
    end,
    prepareChoice: () => current.current?.chooseMicrophone(),
  };
}
