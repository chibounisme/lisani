import { Check, Download } from "lucide-react";
import { useEffect, useState } from "react";
import { format } from "../i18n/format";
import { Dialog } from "../ui/Dialog";
import { useInlineNotice, useNotice } from "../ui/Notices";
import {
  cancelEnglish,
  downloadEnglish,
  modelBytes,
  refreshEnglishModel,
  removeEnglish,
  useEnglishDownload,
} from "./englishDownload";

type Model = ReturnType<typeof useEnglishDownload>;

function downloading(model: Model) {
  return model.phase === "downloading" || model.phase === "cancelling";
}

function Progress({ model }: { model: Model }) {
  const cancelling = model.phase === "cancelling";
  const checking = model.received >= modelBytes;
  return (
    <div className="setting">
      <div className="model-status">
        <div role="status">
          <strong>
            {cancelling
              ? "Cancelling download…"
              : checking
                ? "Verifying English…"
                : "Downloading English"}
          </strong>
        </div>
        <progress aria-label="Download progress" max={modelBytes} value={model.received} />
        <p>{format.decimal(model.received / 1e6)} of 148 MB · Runs in the background</p>
        {model.error && <p role="alert">{model.error}</p>}
      </div>
      <button type="button" className="secondary" onClick={cancelEnglish} disabled={cancelling}>
        Cancel download
      </button>
    </div>
  );
}

export function EnglishDownloadNotice() {
  const model = useEnglishDownload();
  return downloading(model) ? (
    <div className="model">
      <Progress model={model} />
    </div>
  ) : null;
}

export function EnglishModel({ compact = false }: { compact?: boolean }) {
  const model = useEnglishDownload();
  const notify = useNotice();
  useInlineNotice("english");
  const [confirm, ask] = useState(false);
  useEffect(() => {
    void refreshEnglishModel();
  }, []);

  async function download() {
    notify({ id: "english-removal", message: "" });
    const result = await downloadEnglish();
    if (!result) return;
    if (result === "installed") notify({ id: "english", message: "English is ready to use." });
    else
      notify({
        id: "english",
        error: true,
        message: "English download failed.",
        action: { label: "Retry", run: download },
      });
  }

  const checking = model.phase === "checking" || model.status === null;
  const installed = !checking && model.status === "installed";
  return (
    <div className="model">
      {downloading(model) ? (
        <Progress model={model} />
      ) : (
        <div className="setting">
          <div className="model-status">
            <span>Offline transcription</span>
            {!installed && !checking && <p>148 MB from Hugging Face</p>}
            {installed && (
              <span className="installed" role="status">
                <Check />
                Installed on this device
              </span>
            )}
            {model.phase === "checking" && <p role="status">Checking download…</p>}
            {!checking && model.status === "damaged" && (
              <p role="alert">The file didn’t pass verification. Download it again.</p>
            )}
            {model.error && <p role="status">{model.error}</p>}
          </div>
          {installed ? (
            !compact && (
              <button
                className="secondary"
                type="button"
                disabled={model.phase !== "idle"}
                onClick={() => ask(true)}
              >
                Remove English
              </button>
            )
          ) : checking ? (
            model.error &&
            model.phase === "idle" && (
              <button className="secondary" type="button" onClick={refreshEnglishModel}>
                Check again
              </button>
            )
          ) : (
            <button type="button" className="secondary" onClick={download}>
              <Download />
              Download English
            </button>
          )}
        </div>
      )}
      {confirm && installed && (
        <Dialog title="Remove English?" onClose={() => ask(false)}>
          <p>
            Saved transcripts and recordings will stay in your history. You can download English
            again.
          </p>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => ask(false)}>
              Keep English
            </button>
            <button
              type="button"
              className="primary danger"
              onClick={async () => {
                ask(false);
                if (await removeEnglish())
                  notify({ id: "english-removal", message: "English model removed." });
              }}
            >
              Remove download
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
