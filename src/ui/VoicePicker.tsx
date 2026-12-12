import { useEffect, useId, useState } from "react";
import type { Preferences } from "../preferences";
import { ReadAloud } from "./ReadAloud";
import { englishVoices, resolveVoice, voiceId } from "./voices";

function label(voice: SpeechSynthesisVoice) {
  return `${voice.name} · ${voice.lang.replace("_", "-")}`;
}

export function VoicePicker({
  settings,
  update,
}: {
  settings: Pick<Preferences, "voice" | "rate">;
  update: (patch: Partial<Preferences>) => void;
}) {
  const id = useId();
  const hint = `${id}-hint`;
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    const engine = window.speechSynthesis;
    const refresh = () => setVoices(englishVoices(engine));
    engine?.addEventListener?.("voiceschanged", refresh);
    window.addEventListener("focus", refresh);
    refresh();
    return () => {
      engine?.removeEventListener?.("voiceschanged", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const current = resolveVoice(voices, settings.voice);
  const missing = settings.voice && current && voiceId(current) !== settings.voice;
  return (
    <div className="setting">
      <div>
        <label htmlFor={id}>English voice</label>
        <span id={hint} className="sub">
          {!current ? (
            "No local English voice available. You can still read the prompts."
          ) : missing ? (
            <>
              Saved voice unavailable. Using <bdi>{label(current)}</bdi> for now.
            </>
          ) : (
            "For callers and spoken prompts. Only voices on this device are listed."
          )}
        </span>
        {current && (
          <ReadAloud
            text="Hello. How can I help you today?"
            rate={settings.rate}
            voice={voiceId(current)}
            automatic={false}
            preview
          />
        )}
      </div>
      <select
        id={id}
        aria-describedby={hint}
        value={current ? (settings.voice ?? "") : ""}
        disabled={!current}
        onChange={(event) => update({ voice: event.target.value || null })}
      >
        <option value="">{current ? "Local default" : "No local voices"}</option>
        {missing && (
          <option value={settings.voice ?? ""} disabled>
            Saved voice unavailable
          </option>
        )}
        {voices.map((voice) => (
          <option key={voiceId(voice)} value={voiceId(voice)} dir="auto">
            {label(voice)}
          </option>
        ))}
      </select>
    </div>
  );
}
