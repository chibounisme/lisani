import { Square, Volume2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { audio, explain } from "../desktop";
import { usePauseNotices } from "./Notices";
import { prepareVoice, voiceId } from "./voices";

let cancelPrompt: (() => void) | undefined;
const missing = "No offline English voice found. You can still read the prompt.";
const interrupted = "Voice playback stopped. The written prompt is still available.";

export function stopSpeaking() {
  if (!cancelPrompt) return;
  const cancel = cancelPrompt;
  cancelPrompt = undefined;
  cancel();
  window.speechSynthesis?.cancel?.();
}

export function ReadAloud({
  text,
  rate,
  voice,
  automatic,
  preview = false,
}: {
  text: string;
  rate: number;
  voice: string | null;
  automatic: boolean;
  preview?: boolean;
}) {
  const [playing, setPlaying] = useState(false);
  usePauseNotices(playing);
  const [message, setMessage] = useState("");

  const read = useCallback(async () => {
    stopSpeaking();
    const request = new AbortController();
    function cancel() {
      request.abort();
      setPlaying(false);
    }
    function finish(note = "") {
      if (cancelPrompt !== cancel) return;
      cancelPrompt = undefined;
      setPlaying(false);
      setMessage(note);
    }
    cancelPrompt = cancel;
    setPlaying(true);
    setMessage("");
    try {
      await audio.stop();
    } catch (error) {
      return finish(explain(error));
    }
    if (request.signal.aborted) return;
    try {
      const engine = window.speechSynthesis;
      const local = await prepareVoice(engine, voice, request.signal);
      if (request.signal.aborted) return;
      if (!local) return finish(missing);
      const line = new SpeechSynthesisUtterance(text);
      line.voice = local;
      if (line.voice?.localService !== true || voiceId(line.voice) !== voiceId(local))
        return finish(missing);
      line.lang = local.lang;
      line.rate = rate;
      line.onend = () => finish();
      line.onerror = ({ error }) =>
        finish(error === "interrupted" || error === "canceled" ? "" : interrupted);
      engine.speak(line);
    } catch {
      finish(interrupted);
    }
  }, [rate, text, voice]);
  useEffect(() => {
    if (automatic && !preview) {
      const timer = setTimeout(read, 150);
      cancelPrompt = () => clearTimeout(timer);
    }
    return stopSpeaking;
  }, [automatic, preview, read]);
  return (
    <>
      <button className="quiet" type="button" onClick={playing ? stopSpeaking : read}>
        {playing ? (
          <>
            <Square />
            Stop reading
          </>
        ) : (
          <>
            <Volume2 />
            {preview ? "Preview voice" : "Read aloud"}
          </>
        )}
      </button>
      {message && (
        <span role="status" className="hint">
          {message}
        </span>
      )}
    </>
  );
}
