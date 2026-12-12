import { RotateCcw } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { audio, explain, type MicAccess, type Take } from "../desktop";
import { useAnswers } from "../practice/useAnswers";
import type { Preferences } from "../preferences";
import { MicrophonePicker } from "../ui/MicrophonePicker";
import { Player } from "../ui/Player";
import { Recorder } from "../ui/Recorder";
import { EnglishDownloadNotice, EnglishModel } from "./EnglishModel";
import { useEnglishDownload } from "./englishDownload";

const status: Record<MicAccess, string> = {
  prompt: "Your Mac will ask for permission when you start speaking.",
  granted: "Microphone access allowed.",
  denied: "Access denied. Allow Lisani in System Settings under Privacy & Security → Microphone.",
  restricted: "Microphone access is restricted on this Mac.",
  unknown: "Start speaking to check access to the selected microphone.",
};

export function MicCheck({
  settings,
  update,
  active,
  onActive,
}: {
  settings: Preferences;
  update: (patch: Partial<Preferences>) => void;
  active: boolean;
  onActive: (value: boolean) => void;
}) {
  const [access, setAccess] = useState<MicAccess>("unknown");
  const { answers, add, undo, transcribe } = useAnswers(false);
  const model = useEnglishDownload();
  const ready = settings.english && model.status === "installed" && model.phase === "idle";
  const [error, report] = useState("");
  const answer = answers[0];
  const requested = useRef<{ id: number; installation: number } | null>(null);
  const requestTranscript = useEffectEvent((take: Take) => void transcribe(take));
  useEffect(() => {
    if (active || !ready || !answer?.delivery || !answer.take || answer.pending || answer.text)
      return;
    const previous = requested.current;
    if (previous?.id === answer.take.id && previous.installation === model.installation) return;
    requested.current = { id: answer.take.id, installation: model.installation };
    requestTranscript(answer.take);
  }, [active, ready, answer, model.installation]);
  useEffect(() => {
    if (active) return;
    let request = 0;
    function refresh() {
      const current = ++request;
      audio.access().then(
        (result) => {
          if (current === request) setAccess(result);
        },
        () => {
          if (current === request) setAccess("unknown");
        },
      );
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      request++;
      window.removeEventListener("focus", refresh);
    };
  }, [active]);
  async function retry() {
    onActive(true);
    try {
      await undo();
      report("");
    } catch (e) {
      report(explain(e));
    } finally {
      onActive(false);
    }
  }
  return (
    <div className="mic-check">
      <p>The sample stays on this device and is discarded when you leave this step.</p>
      {answer?.take ? (
        <>
          <div inert={active}>
            <Player take={answer.take} />
          </div>
          {active && <p role="status">Discarding sample…</p>}
          {!active && answer.pending && (
            <p role="status">
              {answer.delivery ? "Transcribing on this device…" : "Checking this recording…"}
            </p>
          )}
          {!active && !answer.delivery && answer.message && <p role="status">{answer.message}</p>}
          {!active && answer.delivery && (
            <div className="listening">
              <h2>{answer.text ? "Does this match what you said?" : "Speech detected"}</h2>
              {answer.text ? (
                <p dir="auto" className="quotation">
                  {answer.text}
                </p>
              ) : ready && answer.message && answer.missingModelAt === undefined ? (
                <p role="status">
                  Lisani couldn’t transcribe this sample. Listen back or try recording a full
                  English sentence.
                </p>
              ) : (
                <p>Play the sample and check that you can hear each word.</p>
              )}
            </div>
          )}
          <button type="button" className="secondary" onClick={retry} disabled={active}>
            <RotateCcw /> Try another recording
          </button>
        </>
      ) : (
        <>
          <div inert={active}>
            <MicrophonePicker
              label="Microphone"
              device={settings.device}
              select={(device) => update({ device })}
            />
            <p className="hint">{status[access]}</p>
          </div>
          <p className="sample">
            {settings.english
              ? "Try saying “I can meet you on Thursday morning.”"
              : "Say a short sentence in your own language."}
          </p>
          <Recorder
            access={access}
            device={settings.device}
            selectDevice={(device) => update({ device })}
            english={ready && settings.captions}
            checkInput={false}
            onTake={add}
            onActive={onActive}
            showPicker={false}
          />
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {settings.english ? (
        <div>
          {!active && !ready && model.status && model.phase !== "checking" && (
            <p className="hint">
              {answer?.delivery
                ? model.phase === "downloading"
                  ? "You can listen now. Stay on this step to see the transcript when English is ready."
                  : "Download English to transcribe this sample or continue without it."
                : "You can test your microphone without the English model."}
            </p>
          )}
          <EnglishModel compact />
        </div>
      ) : (
        <EnglishDownloadNotice />
      )}
    </div>
  );
}
