import { invoke } from "@tauri-apps/api/core";
import { useState } from "react";
import { audio, explain, type Take } from "../desktop";
import { format } from "../i18n/format";
import { actions } from "../i18n/messages";
import { Dialog } from "../ui/Dialog";
import { Player } from "../ui/Player";
import { stopSpeaking } from "../ui/ReadAloud";

export function CompareTranscript({
  take,
  original,
  accept,
}: {
  take: Take;
  original: string;
  accept: (text: string) => void;
}) {
  const [open, show] = useState(false);
  const [pending, wait] = useState(false);
  const [error, report] = useState("");
  const [alternative, setAlternative] = useState("");
  const cost = format.dollars((take.durationMs * 0.0045) / 60000);
  const tooLong = take.durationMs > Math.floor((25_000_000 - 44) / 32);
  function close() {
    show(false);
    setAlternative("");
    report("");
  }
  async function send() {
    if (pending || tooLong) return;
    wait(true);
    report("");
    try {
      await audio.stop();
      const next = await invoke<string>("request_transcript", {
        id: take.id,
        durationMs: take.durationMs,
        confirmed: true,
      });
      setAlternative(next);
    } catch (e) {
      report(explain(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="link"
        onClick={async () => {
          stopSpeaking();
          try {
            await audio.stop();
          } catch (error) {
            report(explain(error));
          }
          show(true);
        }}
      >
        Compare with OpenAI
      </button>
      {open && (
        <Dialog
          title={alternative ? "Compare transcripts" : "Send this answer to OpenAI?"}
          locked={pending}
          onClose={close}
        >
          {alternative ? (
            <div className="saved">
              {original && (
                <div>
                  <h3>Current wording</h3>
                  <p className="quotation" dir="auto">
                    {original}
                  </p>
                </div>
              )}
              <div>
                <h3>OpenAI transcript</h3>
                <p className="quotation" dir="auto">
                  {alternative}
                </p>
              </div>
              <p>
                Using the new wording replaces the current text and removes phrase markers. The
                audio stays the same.
              </p>
              <div className="actions">
                <button type="button" className="secondary" onClick={close}>
                  Keep original
                </button>
                <button
                  type="button"
                  className="primary"
                  onClick={() => {
                    accept(alternative);
                    close();
                  }}
                >
                  Use this transcript
                </button>
              </div>
            </div>
          ) : (
            <>
              <p>
                Only this {format.duration(take.durationMs)} recording will go to OpenAI through
                your local helper. Your notes, prompts and other takes stay here.
              </p>
              <Player take={take} />
              {tooLong ? (
                <p role="alert">Choose a recording under 25 MB.</p>
              ) : (
                <p>
                  Estimated API charge of US${cost} at $0.0045 per minute for GPT-Transcribe. Actual
                  charges depend on current pricing.
                </p>
              )}
              {error && <p role="alert">{error}</p>}
              <div className="actions">
                <button type="button" className="secondary" disabled={pending} onClick={close}>
                  {actions.cancel}
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={pending || tooLong}
                  onClick={send}
                >
                  {pending ? "Transcribing…" : "Send this recording"}
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
    </>
  );
}
