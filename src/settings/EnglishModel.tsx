import { Channel, invoke } from "@tauri-apps/api/core";
import { Check, Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { explain } from "../desktop";
import { format } from "../i18n/format";
import { Dialog } from "../ui/Dialog";

type Status = "missing" | "damaged" | "installed";
const bytes = 147_964_211;

export function EnglishModel() {
  const [status, setStatus] = useState<Status | null>(null);
  const [received, progress] = useState<number | null>(null);
  const [confirm, ask] = useState(false);
  const [error, report] = useState("");
  const active = useRef(false);

  useEffect(() => {
    let current = true;
    invoke<Status>("model_status")
      .then((v) => {
        if (current) setStatus(v);
      })
      .catch((e) => {
        if (current) report(explain(e));
      });
    return () => {
      current = false;
    };
  }, []);

  async function download() {
    if (active.current) return;
    active.current = true;
    report("");
    progress(0);
    try {
      const channel = new Channel<number>();
      channel.onmessage = (n) => {
        if (active.current) progress(n);
      };
      await invoke("download_model", { progress: channel });
      setStatus("installed");
    } catch (e) {
      report(explain(e));
    } finally {
      active.current = false;
      progress(null);
    }
  }
  function cancel() {
    void invoke("cancel_download").catch((e) => report(explain(e)));
  }
  async function remove() {
    ask(false);
    report("");
    try {
      await invoke("remove_model");
      setStatus("missing");
    } catch (e) {
      report(explain(e));
    }
  }
  return (
    <section className="model">
      <h2>Offline transcription</h2>
      <div className="setting">
        <div>
          <strong>English · Whisper base.en</strong>
          <p>
            148 MB from Hugging Face. Once installed, the model runs on this device. You can always
            type your answer instead.
          </p>
          {status === "installed" && (
            <span className="installed">
              <Check />
              Installed on this device
            </span>
          )}
          {status === "damaged" && (
            <p role="alert">The file didn’t pass verification. Download it again.</p>
          )}
          {error && <p role="status">{error}</p>}
        </div>
        {status === "installed" ? (
          <button className="secondary" type="button" onClick={() => ask(true)}>
            Remove model
          </button>
        ) : (
          <button
            type="button"
            className="secondary"
            disabled={status === null && !error}
            onClick={download}
          >
            <Download />
            Download English
          </button>
        )}
      </div>
      {received !== null && (
        <Dialog title="Downloading English" onClose={cancel}>
          <p>Checking the download before installation. Your recordings stay on this device.</p>
          <progress aria-label="Download progress" max={bytes} value={received} />
          <div className="bar">
            <span className="hint">{format.decimal(received / 1e6)} of 148 MB</span>
            <button type="button" className="secondary" onClick={cancel}>
              Cancel download
            </button>
          </div>
        </Dialog>
      )}
      {confirm && (
        <Dialog title="Remove the English model?" onClose={() => ask(false)}>
          <p>
            Saved transcripts and recordings will stay in your history. Download the model again to
            transcribe new answers.
          </p>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => ask(false)}>
              Keep model
            </button>
            <button type="button" className="primary danger" onClick={remove}>
              Remove download
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
