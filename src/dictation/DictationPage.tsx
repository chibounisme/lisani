import { AudioLines, Mic, SlidersHorizontal } from "lucide-react";
import { mac } from "../platform";
import { EnglishModel } from "../settings/EnglishModel";
import { useEnglishDownload } from "../settings/englishDownload";
import { StepTitle } from "../ui/StepTitle";
import { shortcutLabel } from "./DictationSettings";
import type { DictationOptions } from "./useShortcut";

type Props = Pick<DictationOptions, "settings" | "shortcut"> & {
  start: () => void;
  configure: () => void;
};

export function DictationPage({ settings, shortcut, start, configure }: Props) {
  const model = useEnglishDownload();
  const ready = model.status === "installed" && model.phase === "idle";
  const keys = shortcut.key !== "off" && shortcutLabel[shortcut.key];
  return (
    <section className="dictation-page">
      <div className="dictation-symbol glass">
        <AudioLines aria-hidden="true" strokeWidth={1.6} />
      </div>
      <StepTitle>Dictation</StepTitle>
      <p>Speak in English, then edit or copy your words here.</p>
      {ready ? (
        <button type="button" className="primary" onClick={start}>
          <Mic /> Start dictation
        </button>
      ) : (
        <EnglishModel compact />
      )}
      <div className="dictation-shortcut glass">
        <div>
          <h2>In other apps</h2>
          {keys ? (
            <p>
              {settings.hold ? "Hold" : "Press"} <kbd dir="ltr">{keys}</kbd>
              {mac && settings.insert ? " in a text field." : " to preview your words."}
            </p>
          ) : shortcut.error ? (
            <p role="alert">{shortcut.error}</p>
          ) : (
            <p>
              Use the {mac ? "menu bar" : "tray"}
              {shortcut.available && " or set a shortcut"}.
            </p>
          )}
        </div>
        <button type="button" className="secondary" onClick={configure}>
          <SlidersHorizontal /> Dictation settings
        </button>
      </div>
    </section>
  );
}
