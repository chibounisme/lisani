import { AudioLines, MessageCircle, MicOff, Phone, VolumeX, Wind } from "lucide-react";
import { useEffect, useState } from "react";
import { StepTitle } from "../ui/StepTitle";
import { Cove } from "./Cove";
import "../styles/breath.css";

type Props = {
  onExit: () => void;
  start: (mode: "pacing" | "call" | "free") => void;
  standalone?: boolean;
  error?: string;
};

export function Breath({ onExit, start, standalone, error }: Props) {
  const [minutes, setMinutes] = useState<1 | 5>(1);
  const [finished, finish] = useState(false);
  const [rest, setRest] = useState(false);
  const [guide, setGuide] = useState("still");

  useEffect(() => {
    if (finished) return;
    const end = performance.now() + minutes * 60_000;
    let timer: number;
    const check = () => {
      window.clearTimeout(timer);
      const left = end - performance.now();
      if (left <= 0) finish(true);
      else timer = window.setTimeout(check, Math.ceil(left));
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [finished, minutes]);

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing || event.defaultPrevented || event.repeat)
        return;
      event.preventDefault();
      onExit();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onExit]);

  const heading = finished
    ? minutes === 1
      ? "A minute has passed."
      : "Five minutes have passed."
    : rest
      ? "Let your hands rest."
      : "Let your shoulders settle.";

  return (
    <div className="breath">
      <header className="toolbar" data-tauri-drag-region={standalone ? undefined : ""}>
        <span>
          <Wind /> Quick breath
        </span>
        <button type="button" className="secondary" onClick={onExit}>
          Done
        </button>
      </header>
      {error && <p role="alert">{error}</p>}
      <main className="breath-content">
        <div className="breath-panel">
          <div className="breath-bar">
            {standalone ? (
              <span>
                <VolumeX /> Silent break
              </span>
            ) : (
              <span>
                <MicOff /> No recording
              </span>
            )}
            <fieldset aria-label="Quiet time">
              {([1, 5] as const).map((length) => (
                <button
                  key={length}
                  type="button"
                  aria-pressed={!finished && length === minutes}
                  onClick={() => {
                    setMinutes(length);
                    finish(false);
                  }}
                >
                  {length === 1
                    ? finished
                      ? "Another minute"
                      : "1 minute"
                    : finished
                      ? "5 more minutes"
                      : "5 minutes"}
                </button>
              ))}
            </fieldset>
          </div>
          <Cove movement={rest || finished ? "still" : guide} />
          <div className="breath-script">
            <StepTitle>{heading}</StepTitle>
            {finished ? (
              <>
                <p>Stay here as long as you like, or try your first line aloud.</p>
                <p className="breath-note">“I’m calling about Tuesday’s appointment.”</p>
              </>
            ) : rest ? (
              <>
                <p>
                  Find a comfortable place for your hands. Let your shoulders soften if you like.
                </p>
                <p className="breath-note">Notice a sound or an object nearby.</p>
              </>
            ) : (
              <>
                <p>Breathe in gently. Let the air out at your own pace.</p>
                <p className="breath-note">
                  If you feel dizzy, uncomfortable or more anxious, stop and return to normal
                  breathing.
                </p>
              </>
            )}
          </div>
          {!finished && (
            <div className="breath-options">
              <button
                type="button"
                onClick={() => {
                  setRest(!rest);
                  setGuide("still");
                }}
              >
                {rest ? "Try gentle breathing" : "Rest your hands instead"}
              </button>
              {!rest && (
                <label className="breath-guide">
                  Visual guide
                  <select value={guide} onChange={(event) => setGuide(event.target.value)}>
                    <option value="still">Still</option>
                    <option value="slow">Slow</option>
                    <option value="slower">Slower</option>
                  </select>
                </label>
              )}
            </div>
          )}
        </div>
        <div className="breath-actions actions">
          <button className="secondary" type="button" onClick={() => start("free")}>
            <MessageCircle /> Practice my first line
          </button>
          <button className="secondary" type="button" onClick={() => start("call")}>
            <Phone /> Practice call
          </button>
          <button className="secondary" type="button" onClick={() => start("pacing")}>
            <AudioLines /> Pace a sentence
          </button>
        </div>
      </main>
    </div>
  );
}
