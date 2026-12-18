import { Square, Volume2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { audio } from "../desktop";
import { partnerMessages } from "../i18n/Partner";
import { useI18n } from "../i18n/useI18n";
import { usePauseNotices } from "./Notices";
import { prepareVoice, voiceId } from "./voices";

type VoiceIssue = "missing" | "interrupted" | { cause: unknown };

let cancelPrompt: (() => void) | undefined;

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
  const { language, explain } = useI18n();
  const copy = partnerMessages[language];
  const [playing, setPlaying] = useState(false);
  usePauseNotices(playing);
  const [issue, setIssue] = useState<VoiceIssue>();

  const read = useCallback(async () => {
    stopSpeaking();
    const request = new AbortController();
    function cancel() {
      request.abort();
      setPlaying(false);
    }
    function finish(note?: VoiceIssue) {
      if (cancelPrompt !== cancel) return;
      cancelPrompt = undefined;
      setPlaying(false);
      setIssue(note);
    }
    cancelPrompt = cancel;
    setPlaying(true);
    setIssue(undefined);
    try {
      await audio.stop();
    } catch (error) {
      return finish({ cause: error });
    }
    if (request.signal.aborted) return;
    try {
      const engine = window.speechSynthesis;
      const local = await prepareVoice(engine, voice, request.signal);
      if (request.signal.aborted) return;
      if (!local) return finish("missing");
      const line = new SpeechSynthesisUtterance(text);
      line.voice = local;
      if (line.voice?.localService !== true || voiceId(line.voice) !== voiceId(local))
        return finish("missing");
      line.lang = local.lang;
      line.rate = rate;
      line.onend = () => finish();
      line.onerror = ({ error }) =>
        finish(error === "interrupted" || error === "canceled" ? undefined : "interrupted");
      engine.speak(line);
    } catch {
      finish("interrupted");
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
            {copy.stopReading}
          </>
        ) : (
          <>
            <Volume2 />
            {preview ? copy.preview : copy.read}
          </>
        )}
      </button>
      {issue && (
        <span role="status" className="hint">
          {typeof issue === "string" ? copy[issue] : explain(issue.cause)}
        </span>
      )}
    </>
  );
}
