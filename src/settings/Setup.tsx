import { ArrowLeft, ArrowRight, Check, ChevronRight } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import logo from "../assets/lisani.png";
import { audio, explain } from "../desktop";
import { DictationSettings } from "../dictation/DictationSettings";
import type { DictationOptions } from "../dictation/useShortcut";
import { OpenAISettings } from "../openai/OpenAISettings";
import { useMenu } from "../shell/useMenu";
import { Soundscape } from "../ui/Soundscape";
import { StepTitle } from "../ui/StepTitle";
import { EnglishDownloadNotice, EnglishModel } from "./EnglishModel";
import { Language } from "./Language";
import { MicCheck } from "./MicCheck";

type Step = "welcome" | "microphone";
const key = "lisani.setup.v1";

export function firstRun() {
  try {
    return localStorage.getItem(key) !== "done";
  } catch {
    return true;
  }
}

function Option({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="setup-option"
      name="options"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        {label}
        <ChevronRight />
      </summary>
      {open && children}
    </details>
  );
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
        {!micOnly && (
          <button type="button" className="quiet" disabled={busy} onClick={() => go("done")}>
            Skip setup
          </button>
        )}
      </header>
      <main key={step}>
        <div className="setup-body">
          {welcome ? (
            <>
              <div className="welcome-art">
                <Soundscape />
                <img src={logo} alt="" draggable={false} />
                <StepTitle>Welcome to Lisani</StepTitle>
              </div>
              <div className="settings-group glass">
                <Language english={settings.english} change={(english) => update({ english })} />
                {settings.english ? <EnglishModel compact /> : <EnglishDownloadNotice />}
              </div>
              <div className="settings-group glass">
                <Option label="OpenAI coaching">
                  <OpenAISettings />
                </Option>
                <Option label="Dictation in other apps">
                  <DictationSettings settings={settings} update={update} shortcut={shortcut} />
                </Option>
              </div>
            </>
          ) : (
            <>
              <StepTitle>Test your microphone</StepTitle>
              <MicCheck settings={settings} update={update} active={busy} onActive={wait} />
            </>
          )}
          {(error || warning) && <p role="alert">{error || warning}</p>}
        </div>
      </main>
      <footer className="actions setup-actions">
        {!welcome && !micOnly && (
          <button type="button" className="secondary" disabled={busy} onClick={() => go("welcome")}>
            <ArrowLeft />
            Back
          </button>
        )}
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => go(welcome ? "microphone" : "done")}
        >
          {micOnly ? (
            "Back to Settings"
          ) : welcome ? (
            <>
              Continue
              <ArrowRight />
            </>
          ) : (
            <>
              Finish setup
              <Check />
            </>
          )}
        </button>
      </footer>
    </div>
  );
}
