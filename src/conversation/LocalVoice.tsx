import { Download } from "lucide-react";
import { useState } from "react";
import { format } from "../i18n/format";
import { Dialog } from "../ui/Dialog";
import { useInlineNotice } from "../ui/Notices";
import { ProviderLink } from "./ProviderLink";
import type { useLocalVoice } from "./useLocalVoice";

export function LocalVoice({ local }: { local: ReturnType<typeof useLocalVoice> }) {
  useInlineNotice("local-voice");
  const [remove, ask] = useState(false);
  const { phase, received, info, error } = local;
  const downloading = phase === "downloading" || phase === "cancelling";
  const installed = info?.status === "installed";
  const size = info ? format.decimal(info.bytes / 1e9) : "";
  const removeButton = (
    <button type="button" className="quiet" onClick={() => ask(true)}>
      Remove local voice
    </button>
  );
  return (
    <div className="model">
      <div className="setting">
        <div className="model-status">
          <strong>Local voice</strong>
          {phase === "checking" && <p role="status">Checking model files…</p>}
          {phase === "removing" && <p role="status">Removing local voice…</p>}
          {phase === "idle" &&
            info &&
            (info.status === "unsupported" ? (
              <p>This computer needs a different local model.</p>
            ) : installed ? (
              <p role="status">Installed · {size} GB</p>
            ) : (
              <>
                <p>{size} GB from Hugging Face and GitHub. English only.</p>
                <ProviderLink page="localLicense">LFM Open License</ProviderLink>
                {info.status === "damaged" && (
                  <>
                    <p role="alert">
                      Some voice files are missing or damaged. Download again to repair.
                    </p>
                    {removeButton}
                  </>
                )}
              </>
            ))}
          {downloading && info && (
            <>
              <p role="status">
                {phase === "cancelling"
                  ? "Cancelling…"
                  : received >= info.bytes
                    ? "Verifying files…"
                    : "Downloading local voice…"}
              </p>
              <progress aria-label="Local voice download" value={received} max={info.bytes} />
              <p>
                {format.count(Math.floor(received / 1e6))} of{" "}
                {format.count(Math.ceil(info.bytes / 1e6))} MB
              </p>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
        {downloading ? (
          <button
            type="button"
            className="secondary"
            onClick={local.cancel}
            disabled={phase === "cancelling"}
          >
            Cancel download
          </button>
        ) : (
          phase === "idle" &&
          info?.status !== "unsupported" &&
          (installed ? (
            removeButton
          ) : info ? (
            <button type="button" className="secondary" onClick={local.install}>
              <Download /> Download voice
            </button>
          ) : (
            <button type="button" className="quiet" onClick={local.check}>
              Check again
            </button>
          ))
        )}
      </div>
      {remove && (
        <Dialog title="Remove local voice?" onClose={() => ask(false)}>
          <p>
            The model and runtime will be removed. Your recordings and offline transcription stay
            here.
          </p>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => ask(false)}>
              Keep voice
            </button>
            <button
              type="button"
              className="primary danger"
              onClick={() => {
                ask(false);
                void local.remove();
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
