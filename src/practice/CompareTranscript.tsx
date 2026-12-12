import { invoke } from "@tauri-apps/api/core";
import { useState } from "react";
import { audio, type Take } from "../desktop";
import { format } from "../i18n/format";
import { actions } from "../i18n/messages";
import { failure, keyStatus, type Status } from "../openai/client";
import { Dialog } from "../ui/Dialog";
import { Player } from "../ui/Player";
import { stopSpeaking } from "../ui/ReadAloud";

type Props = {
  take: Take;
  original: string;
  accept: (text: string) => void;
};

export function CompareTranscript(props: Props) {
  return <Compare key={props.take.id} {...props} />;
}

function Compare({ take, original, accept }: Props) {
  const [open, show] = useState(false);
  const [pending, wait] = useState(false);
  const [error, report] = useState("");
  const [alternative, setAlternative] = useState("");
  const [status, setStatus] = useState<Status>();
  const helper = status?.storage === "none";
  const cost = format.dollars((take.durationMs * 0.0045) / 60000);
  const tooLong = take.durationMs > Math.floor((25_000_000 - 44) / 32);
  function close() {
    show(false);
    setAlternative("");
    setStatus(undefined);
    report("");
  }
  async function send() {
    if (pending || tooLong || !status) return;
    wait(true);
    report("");
    try {
      await audio.stop();
      const next = await invoke<string>("request_transcript", {
        id: take.id,
        durationMs: take.durationMs,
        confirmed: true,
        ...(helper ? {} : { revision: status.revision }),
      });
      setAlternative(next);
    } catch (e) {
      report(failure(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="link"
        disabled={pending}
        onClick={async () => {
          stopSpeaking();
          report("");
          wait(true);
          try {
            await audio.stop();
            setStatus(await keyStatus());
            show(true);
          } catch (error) {
            report(failure(error));
          } finally {
            wait(false);
          }
        }}
      >
        Compare with OpenAI
      </button>
      {!open && error && <p role="alert">{error}</p>}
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
                Only this {format.duration(take.durationMs)} recording will go to OpenAI
                {helper ? " through your local transcription helper" : " using your active API key"}
                . Your notes, prompts and other takes stay here.
              </p>
              {helper && (
                <p className="hint">
                  Start the helper on this device or add your API key in Settings first.
                </p>
              )}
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
