import { invoke } from "@tauri-apps/api/core";
import { Clock3, PenOff, Square, TriangleAlert, X } from "lucide-react";
import { useEffect, useState } from "react";
import { mac } from "../platform";
import { defaults, type Preferences } from "../preferences";
import { SignalBars } from "../ui/SignalBars";
import { useAppearance } from "../ui/useAppearance";
import "../styles/indicator.css";

type Frame = {
  writing: keyof typeof modes;
  phase: "opening" | "recording" | "finishing";
  levels: number[];
  clipping: boolean;
  appearance: Pick<Preferences, "theme" | "largeText">;
};

const modes = {
  live: { label: "Live insertion", icon: null },
  final: { label: "Insert on stop", icon: Clock3 },
  off: { label: "No insertion", icon: PenOff },
};
const unavailable = mac ? "Use menu bar" : "Use tray";

function Signal({ levels, writing, clipping }: Frame) {
  const Cue = clipping ? TriangleAlert : modes[writing].icon;
  return (
    <div className="indicator-signal" data-clipping={clipping}>
      {Cue && <Cue aria-hidden="true" />}
      <SignalBars levels={levels} compact />
      <meter aria-label="Signal strength" min={0} max={1} value={Math.max(0, ...levels)} />
    </div>
  );
}

export function Indicator() {
  const [frame, show] = useState<Frame | null>(null);
  const [pending, request] = useState<"stop" | "cancel" | null>(null);
  const [error, report] = useState("");

  useAppearance(frame?.appearance ?? defaults);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const next = await invoke<Frame | null>("indicator_state");
        if (!active) return;
        show(next);
        if (next) timer = setTimeout(refresh, next.phase === "recording" ? 33 : 90);
      } catch {
        if (!active) return;
        show(null);
        report(unavailable);
      }
    }
    void refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  async function stop(cancel: boolean) {
    report("");
    request(cancel ? "cancel" : "stop");
    try {
      await invoke("indicator_stop", { cancel });
    } catch {
      request(null);
      report(unavailable);
    }
  }

  if (!frame && !error) return null;
  const recording = frame?.phase === "recording" && !pending;
  const status = recording
    ? `Recording. ${modes[frame.writing].label}${frame.clipping ? ". Input too loud" : ""}`
    : pending === "cancel"
      ? "Cancelling"
      : pending === "stop" || frame?.phase === "finishing"
        ? "Finishing"
        : "Starting";

  return (
    <main className="dictation-indicator glass" aria-label="Lisani dictation">
      <button
        type="button"
        className="indicator-cancel"
        title="Cancel dictation"
        aria-label="Cancel dictation"
        disabled={!frame || pending === "cancel"}
        onClick={() => stop(true)}
      >
        <X aria-hidden="true" />
      </button>
      <div className="indicator-center" title={error || status}>
        {error ? (
          <span role="alert">{error}</span>
        ) : (
          <>
            <span role="status" className={recording ? "visually-hidden" : undefined}>
              {status}
            </span>
            {recording && <Signal {...frame} />}
          </>
        )}
      </div>
      <button
        type="button"
        className="indicator-stop"
        title="Stop dictation"
        aria-label="Stop dictation"
        disabled={!recording}
        onClick={() => stop(false)}
      >
        <Square aria-hidden="true" fill="currentColor" />
      </button>
    </main>
  );
}
