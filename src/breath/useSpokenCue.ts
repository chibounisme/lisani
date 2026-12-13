import { useEffect, useState } from "react";
import { preferences } from "../preferences";
import { prepareVoice, voiceId } from "../ui/voices";

type Sound = "off" | "on" | "missing" | "failed";

export function useSpokenCue(cue: string | null, until?: number) {
  const [sound, setSound] = useState<Sound>("off");
  const active = sound === "on";

  useEffect(() => {
    if (!active) return;
    const engine = window.speechSynthesis;
    const request = new AbortController();
    let line: SpeechSynthesisUtterance | undefined;

    async function speak(words: string) {
      const local = await prepareVoice(engine, preferences().voice, request.signal);
      if (request.signal.aborted) return;
      if (!local) return setSound("missing");
      // A late voice mustn't ask for an inhale just before the exhale.
      if (until !== undefined && until - performance.now() < 1_500) return;
      const next = new SpeechSynthesisUtterance();
      next.text = words;
      next.voice = local;
      if (next.voice?.localService !== true || voiceId(next.voice) !== voiceId(local))
        return setSound("missing");
      next.lang = local.lang;
      next.rate = 0.9;
      next.onend = () => {
        line = undefined;
      };
      next.onerror = () => {
        if (!request.signal.aborted) setSound("failed");
      };
      line = next;
      engine.speak(next);
    }

    function stop() {
      request.abort();
      if (line) engine.cancel();
      line = undefined;
    }
    function mute() {
      stop();
      setSound("off");
    }
    const options = { signal: request.signal };
    window.addEventListener("blur", mute, options);
    window.addEventListener("pagehide", mute, options);
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) mute();
      },
      options,
    );

    if (cue) {
      void speak(cue).catch((error) => {
        if (request.signal.aborted) return;
        if (!(error instanceof DOMException)) throw error;
        setSound("failed");
      });
    }
    return stop;
  }, [active, cue, until]);

  const warning =
    sound === "missing"
      ? "No offline English voice found. Follow the words on screen."
      : sound === "failed"
        ? "Couldn’t play spoken cues. Follow the words on screen."
        : "";
  return { active, warning, toggle: () => setSound(active ? "off" : "on") };
}
