import { Square, Volume2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { audio, explain } from "../desktop";

let cancelPrompt: (() => void) | undefined;

export function stopSpeaking() {
  cancelPrompt?.();
  cancelPrompt = undefined;
  window.speechSynthesis?.cancel();
}

export function ReadAloud({
  text,
  rate,
  automatic,
}: {
  text: string;
  rate: number;
  automatic: boolean;
}) {
  const [playing, setPlaying] = useState(false);
  const [message, setMessage] = useState("");

  const read = useCallback(async () => {
    const engine = window.speechSynthesis;
    const voices =
      engine?.getVoices().filter((voice) => voice.localService && /^en[-_]/i.test(voice.lang)) ??
      [];
    const voice = voices.find((v) => v.name === "Samantha") ?? voices[0];
    if (!voice) {
      setMessage("No offline English voice found. Check the voices installed on this device.");
      return;
    }
    stopSpeaking();
    let cancelled = false;
    cancelPrompt = () => {
      cancelled = true;
      setPlaying(false);
    };
    try {
      await audio.stop();
    } catch (error) {
      if (!cancelled) setMessage(explain(error));
      return;
    }
    if (cancelled) return;
    const line = new SpeechSynthesisUtterance(text);
    line.voice = voice;
    line.lang = voice.lang;
    line.rate = rate;
    line.onend = () => {
      if (!cancelled) setPlaying(false);
    };
    line.onerror = (event) => {
      if (cancelled) return;
      setPlaying(false);
      if (event.error !== "interrupted" && event.error !== "canceled")
        setMessage("Voice playback stopped. The written prompt is still available.");
    };
    setMessage("");
    setPlaying(true);
    engine.speak(line);
  }, [rate, text]);
  useEffect(() => {
    if (automatic) {
      const timer = setTimeout(read, 150);
      cancelPrompt = () => clearTimeout(timer);
    }
    return stopSpeaking;
  }, [automatic, read]);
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
            Read aloud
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
