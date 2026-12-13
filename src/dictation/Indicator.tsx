import { invoke } from "@tauri-apps/api/core";
import { Square, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { mac } from "../platform";
import { defaults, type Preferences } from "../preferences";
import { useAppearance } from "../ui/useAppearance";
import "../styles/indicator.css";

const phases = { opening: "Starting", recording: "Recording", finishing: "Finishing" };
const writing = { live: "Live", final: "On stop", off: "Preview" };
type Frame = {
  writing: keyof typeof writing;
  phase: keyof typeof phases;
  levels: number[];
  clipping: boolean;
  words: string;
  appearance: Pick<Preferences, "theme" | "largeText">;
};
const unavailable = "Use the menu bar or tray controls.";

function Levels({ levels }: { levels: number[] }) {
  const latest = levels.slice(-23);
  const bars = latest.map((level, i) => {
    const height = Math.round(Math.sqrt(level) * 13);
    return `M${(23 - latest.length + i) * 4 + 2} ${16 - height}v${height * 2 + 1}`;
  });
  return (
    <div className="signal" dir="ltr">
      <svg
        className="indicator-levels"
        viewBox="0 0 92 33"
        aria-hidden="true"
        preserveAspectRatio="none"
      >
        <path d={bars.join("")} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      <meter aria-label="Recent microphone peak" min={0} max={1} value={Math.max(...levels)} />
    </div>
  );
}

export function Indicator() {
  const [frame, show] = useState<Frame | null>(null);
  const [pending, request] = useState<"stop" | "cancel" | null>(null);
  const [error, report] = useState("");
  const caption = useRef<HTMLParagraphElement>(null);

  useAppearance(frame?.appearance ?? defaults);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const next = await invoke<Frame | null>("indicator_state");
        if (!active) return;
        show(next);
        if (next) timer = setTimeout(refresh, next.phase === "recording" ? 90 : 180);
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

  const recording = frame?.phase === "recording" && !pending;
  const clipping = recording && frame.clipping;
  const words = recording ? frame.words : "";
  const levels = recording ? frame.levels : [];
  useLayoutEffect(() => {
    if (words && caption.current) caption.current.scrollTop = caption.current.scrollHeight;
  }, [words]);

  async function stop(cancel: boolean) {
    request(cancel ? "cancel" : "stop");
    try {
      await invoke("indicator_stop", { cancel });
    } catch {
      request(null);
      report(unavailable);
    }
  }

  if (!frame && !error) return null;
  const status =
    pending === "cancel"
      ? "Cancelling"
      : pending === "stop"
        ? "Finishing"
        : frame
          ? phases[frame.phase]
          : "Dictation";
  return (
    <main className="dictation-indicator" data-rounded={mac} aria-label="Lisani dictation">
      <header>
        <span className="indicator-mic" data-active={recording} />
        <h1 aria-live="polite">{status}</h1>
        <small role="status" data-clipping={clipping}>
          {clipping ? "Input too loud" : recording ? writing[frame.writing] : ""}
        </small>
        <button
          type="button"
          className="primary recording"
          disabled={!recording}
          onClick={() => stop(false)}
        >
          <Square fill="currentColor" />
          Stop
        </button>
        <button
          type="button"
          className="quiet"
          title="Cancel"
          aria-label="Cancel"
          disabled={!frame || pending === "cancel"}
          onClick={() => stop(true)}
        >
          <X />
        </button>
      </header>
      <div className="indicator-readout">
        {error ? (
          <p role="alert">{error}</p>
        ) : words ? (
          <p ref={caption} dir="auto">
            {words}
          </p>
        ) : (
          <p>
            {recording
              ? "Listening…"
              : pending === "cancel"
                ? "Discarding…"
                : status === "Finishing"
                  ? "Writing your words…"
                  : "Opening microphone…"}
          </p>
        )}
        {levels.length > 0 && <Levels levels={levels} />}
      </div>
    </main>
  );
}
