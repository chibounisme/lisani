import { useEffect, useId, useState } from "react";
import { partnerMessages } from "../i18n/Partner";
import { useI18n } from "../i18n/useI18n";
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
  settings: { voice: string | null; rate: number };
  update: (patch: Partial<Preferences>) => void;
}) {
  const { language } = useI18n();
  const copy = partnerMessages[language];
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
    <div className="setting voice-picker">
      <div>
        <label htmlFor={id}>{copy.englishVoice}</label>
        <span id={hint} className="sub">
          {!current ? copy.noVoice : missing ? copy.fallback(label(current)) : copy.localOnly}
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
        <option value="">{current ? copy.localDefault : copy.none}</option>
        {missing && (
          <option value={settings.voice ?? ""} disabled>
            {copy.unavailable}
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
