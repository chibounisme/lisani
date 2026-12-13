import { Copy } from "lucide-react";
import { useEffectEvent, useLayoutEffect, useState } from "react";
import type { Meter } from "../desktop";
import { AnswerReview } from "../practice/AnswerReview";
import { Dialog } from "../ui/Dialog";
import { useMeter } from "../ui/useMeter";
import { usePreview } from "../ui/usePreview";
import { type Props, useDictation } from "./useDictation";

function Capture({
  live,
  stop,
  frame,
}: {
  live: boolean;
  stop: () => void;
  frame: (meter: Meter) => void;
}) {
  const meter = useMeter(stop, frame);
  usePreview(live ? meter?.recordingId : undefined);
  return null;
}

export function Dictation(props: Props) {
  const { phase, answer, message, live, stop, close, frame, change } = useDictation(props);
  const [playing, setPlaying] = useState(false);
  const [notice, notify] = useState("");
  const text = answer?.text ?? "";
  const reviewing = props.request.source === "review";
  const exit = useEffectEvent(() => void close());

  useLayoutEffect(() => {
    let timer: number;
    function reset() {
      window.clearTimeout(timer);
      if (!playing && (phase === "result" || phase === "error"))
        timer = window.setTimeout(() => exit(), 120000);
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
  }, [phase, playing]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      notify("Copied to clipboard.");
    } catch {
      notify("Select the text and use the Copy command.");
    }
  }

  if (phase === "recording") return <Capture live={live} stop={stop} frame={frame} />;
  if (phase === "opening" || phase === "finishing") return null;
  const failed = phase === "error";
  return (
    <Dialog
      title={failed ? "Dictation" : reviewing ? "Review dictation" : "Dictated text"}
      onClose={close}
    >
      <div className="dictation-result">
        <p className="hint">
          This window closes after two minutes of inactivity. Playback keeps it open.
        </p>
        {message && <p role={failed ? "alert" : "status"}>{message}</p>}
        {answer && (
          <>
            {reviewing ? null : text || answer.source ? (
              <textarea
                aria-label="Dictated text"
                dir="auto"
                value={text}
                rows={4}
                onChange={(event) => {
                  change({ text: event.target.value, segments: [], source: "speaker" });
                  notify("");
                }}
              />
            ) : null}
            {answer.take && (
              <AnswerReview
                answer={answer}
                change={change}
                exercise={{ review: "Listen for the pause before your main point." }}
                english
                task="Dictate a clear message in your own words."
                provider={props.settings.provider}
                followUp={false}
                showTranscript={reviewing}
                onPlayback={setPlaying}
              />
            )}
            {notice && <p role="status">{notice}</p>}
            {!reviewing && text.trim() && (
              <div className="actions">
                <button type="button" className="primary" onClick={copy}>
                  <Copy />
                  Copy text
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
