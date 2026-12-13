import { X } from "lucide-react";
import { useEffect, useEffectEvent, useRef } from "react";
import type { Take } from "../desktop";
import { useAnswers } from "../practice/useAnswers";
import { keyboardScroll } from "../ui/keyboardScroll";
import { Player } from "../ui/Player";
import { useEnglishDownload } from "./englishDownload";

export function MicSample({
  take,
  english,
  close,
}: {
  take: Take;
  english: boolean;
  close: () => void;
}) {
  const { answers, add, transcribe } = useAnswers(false);
  const answer = answers[0];
  const model = useEnglishDownload();
  const ready = english && model.status === "installed" && model.phase === "idle";
  const checked = useRef(false);
  const requested = useRef<number | null>(null);
  const analyse = useEffectEvent(() => add(take));
  const requestTranscript = useEffectEvent(() => void transcribe(take));

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    analyse();
  }, []);

  useEffect(() => {
    if (!ready || !answer?.delivery || answer.pending || answer.text) return;
    if (requested.current === model.installation) return;
    requested.current = model.installation;
    requestTranscript();
  }, [ready, answer, model.installation]);

  function status() {
    if (!answer || (answer.pending && !answer.delivery)) return "Checking this recording…";
    if (!answer.delivery) return answer.message;
    if (!english || answer.text) return;
    if (answer.pending) return "Transcribing on this device…";
    if (ready && answer.message && answer.missingModelAt === undefined)
      return "Lisani couldn’t transcribe this sample. Try a full English sentence.";
    if (model.phase === "idle" && model.status && !ready)
      return "Download English to transcribe this sample.";
  }

  const message = status();
  return (
    <div className="mic-sample">
      <div className="sample-controls">
        <Player take={take} />
        <button
          type="button"
          className="icon"
          aria-label="Close sample"
          title="Close sample"
          onClick={close}
        >
          <X />
        </button>
      </div>
      <div className="sample-result" role="status">
        {answer?.delivery && <span>Speech detected</span>}
        {message && <p>{message}</p>}
      </div>
      {english && answer?.text && (
        <p ref={keyboardScroll} dir="auto" className="quotation">
          {answer.text}
        </p>
      )}
    </div>
  );
}
