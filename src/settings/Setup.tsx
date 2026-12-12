import { ArrowLeft, ArrowRight, Check, LockKeyhole } from "lucide-react";
import { useRef, useState } from "react";
import logo from "../assets/lisani.png";
import { audio, explain } from "../desktop";
import { type DictationOptions, DictationSettings } from "../dictation/DictationSettings";
import { OpenAISettings } from "../openai/OpenAISettings";
import { useMenu } from "../shell/useMenu";
import { Soundscape } from "../ui/Soundscape";
import { StepTitle } from "../ui/StepTitle";
import { VoicePicker } from "../ui/VoicePicker";
import { Appearance } from "./Appearance";
import { EnglishDownloadNotice, EnglishModel } from "./EnglishModel";
import { Language } from "./Language";
import { MicCheck } from "./MicCheck";

type Step = "welcome" | "microphone" | "options";
const steps = {
  welcome: "Welcome to Lisani",
  microphone: "Test your microphone",
  options: "Practice options",
};
const key = "lisani.setup.v1";
export function firstRun() {
  try {
    return localStorage.getItem(key) !== "done";
  } catch {
    return true;
  }
}

export function Setup({
  micOnly,
  settings,
  update,
  close,
  warning,
  shortcut,
}: DictationOptions & {
  micOnly: boolean;
  close: (error?: string) => void;
  warning: string;
}) {
  const [step, show] = useState<Step>(micOnly ? "microphone" : "welcome");
  const [busy, wait] = useState(false);
  const [error, report] = useState("");
  const lock = useRef(false);
  const welcome = step === "welcome";
  const last = step === "options";

  async function go(to: Step | "done" | "quit") {
    if (busy || lock.current) return;
    lock.current = true;
    wait(true);
    report("");
    try {
      if (step === "microphone") await audio.clear(to === "quit");
      if (to === "quit") return;
      if (to === "done") {
        if (micOnly) return close();
        try {
          localStorage.setItem(key, "done");
          close();
        } catch {
          close("Couldn’t save setup. You may see it again when you open Lisani.");
        }
        return;
      }
      if (to === "microphone") await audio.begin();
      show(to);
    } catch (e) {
      report(explain(e));
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  useMenu((action) => {
    if (action === "quit" && step === "microphone") {
      if (busy) report("Finish or cancel the sample before quitting.");
      else void go("quit");
    }
  });
  return (
    <div className="setup">
      <header data-tauri-drag-region="" className="toolbar">
        {micOnly ? (
          <span>Settings · Microphone</span>
        ) : (
          <>
            <span>Setup · {welcome ? 1 : last ? 3 : 2} of 3</span>
            <button type="button" className="quiet" disabled={busy} onClick={() => go("done")}>
              Skip setup
            </button>
          </>
        )}
      </header>
      <main key={step}>
        <div className="setup-body">
          {welcome && (
            <div className="welcome-art">
              <Soundscape />
              <img src={logo} alt="" draggable={false} />
            </div>
          )}
          <StepTitle>{steps[step]}</StepTitle>
          {welcome && (
            <>
              <p>
                Practice a call, rehearse a talk or just think out loud. You decide when to stop and
                what to keep.
              </p>
              <Language english={settings.english} change={(english) => update({ english })} />
              {settings.english ? <EnglishModel /> : <EnglishDownloadNotice />}
              <Appearance theme={settings.theme} change={(theme) => update({ theme })} />
            </>
          )}
          {step === "microphone" && (
            <MicCheck settings={settings} update={update} active={busy} onActive={wait} />
          )}
          {last && (
            <>
              <p>
                Start with offline practice. You can change these choices in Settings at any time.
              </p>
              <EnglishDownloadNotice />
              <VoicePicker settings={settings} update={update} />
              <details className="setup-dictation">
                <summary>Dictation in other apps</summary>
                <DictationSettings settings={settings} update={update} shortcut={shortcut} />
              </details>
              <OpenAISettings
                enabled={settings.provider}
                english={settings.english}
                onChange={(provider) => update({ provider })}
              />
              <p className="hint setup-privacy">
                <LockKeyhole /> Lisani asks before sending each recording or answer to OpenAI.
              </p>
            </>
          )}
          {(error || warning) && <p role="alert">{error || warning}</p>}
        </div>
      </main>
      <footer className="setup-actions">
        {!welcome && !micOnly && (
          <button
            type="button"
            className="quiet"
            disabled={busy}
            onClick={() => go(last ? "microphone" : "welcome")}
          >
            <ArrowLeft />
            Back
          </button>
        )}
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => go(last || micOnly ? "done" : welcome ? "microphone" : "options")}
        >
          {micOnly ? (
            "Back to Settings"
          ) : last ? (
            <>
              Finish setup
              <Check />
            </>
          ) : (
            <>
              Continue
              <ArrowRight />
            </>
          )}
        </button>
      </footer>
    </div>
  );
}
