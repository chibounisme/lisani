import { Copy, Mic, Square, X } from "lucide-react";
import { useState } from "react";
import { AnswerReview } from "../practice/AnswerReview";
import type { Preferences } from "../preferences";
import { EnglishModel } from "../settings/EnglishModel";
import { LiveInput } from "../ui/LiveInput";
import { StepTitle } from "../ui/StepTitle";
import { type Request, useDictation } from "./useDictation";

export function Dictation({
  request,
  settings,
  onExit,
}: {
  request: Request;
  settings: Preferences;
  onExit: () => void;
}) {
  const { phase, device, answer, message, start, stop, close, change, frame } = useDictation(
    request,
    settings,
    onExit,
  );
  const [notice, notify] = useState("");
  const text = answer?.text ?? "";
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      notify("Copied to clipboard.");
    } catch {
      notify("Select the text above and use the Copy command.");
    }
  }
  const active = ["recording", "opening", "finishing"].includes(phase);
  return (
    <div className="session">
      <header className="toolbar" data-tauri-drag-region="">
        <span>English · On this device</span>
        <button
          type="button"
          className="icon"
          aria-label={active ? "Cancel dictation" : "Close dictation"}
          onClick={close}
        >
          <X />
        </button>
      </header>
      <main className="page review dictation">
        <StepTitle>{phase === "result" ? "Check your words" : "Dictation"}</StepTitle>
        {message && <p role={phase === "error" ? "alert" : "status"}>{message}</p>}
        {phase === "model" && <EnglishModel compact />}
        {phase === "ready" && (
          <p>
            Try saying a sentence here. Your microphone may pick up nearby voices. Nothing goes into
            another app during this test.
          </p>
        )}
        {active ? (
          <div className="dictation-active">
            {phase === "recording" && (
              <>
                <LiveInput english={settings.captions} onInterrupted={stop} frame={frame} />
                {device && (
                  <p className="hint" dir="auto">
                    {device}
                  </p>
                )}
                <button type="button" className="primary recording" onClick={stop}>
                  <Square fill="currentColor" />
                  Stop dictation
                </button>
              </>
            )}
            {phase !== "recording" && (
              <p role="status">
                {phase === "opening" ? "Opening microphone…" : "Transcribing on this device…"}
              </p>
            )}
          </div>
        ) : answer ? (
          <>
            <label className="field">
              Dictated text
              <textarea
                dir="auto"
                value={text}
                rows={4}
                onChange={(event) => {
                  change({ text: event.target.value, segments: [], source: "speaker" });
                  notify("");
                }}
              />
            </label>
            <p className="hint">
              Clears after two minutes of inactivity. Nothing is saved to Progress.
            </p>
            {answer.take && (
              <AnswerReview
                answer={answer}
                change={change}
                exercise={{
                  review: "Does the recording match what you meant to type?",
                  cue: "Listen for names, dates and words that change the meaning.",
                }}
                english
                provider={false}
                followUp={false}
                showTranscript={false}
              />
            )}
            {notice && <p role="status">{notice}</p>}
            <div className="actions review-actions">
              <button type="button" className="secondary" onClick={close}>
                Done
              </button>
              <button type="button" disabled={!text.trim()} className="primary" onClick={copy}>
                <Copy />
                Copy text
              </button>
            </div>
          </>
        ) : (
          <div className="actions">
            <button type="button" className="primary" onClick={start}>
              <Mic />
              Start dictation
            </button>
            <button type="button" className="secondary" onClick={close}>
              Done
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
