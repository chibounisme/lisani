import { Check, ChevronRight } from "lucide-react";
import { useState } from "react";
import logo from "../assets/lisani.png";
import { OpenAISettings } from "../openai/OpenAISettings";
import { StepTitle } from "../ui/StepTitle";
import { EnglishDownloadNotice, EnglishModel } from "./EnglishModel";
import { Language } from "./Language";
import { MicCheck, type MicOptions } from "./MicCheck";

const key = "lisani.setup.v1";

export function firstRun() {
  try {
    return localStorage.getItem(key) !== "done";
  } catch {
    return true;
  }
}

export function Setup({
  settings,
  update,
  close,
  warning,
  micTest,
}: MicOptions & {
  close: (error?: string) => void;
  warning: string;
}) {
  const [coaching, setCoaching] = useState(false);

  function finish() {
    try {
      localStorage.setItem(key, "done");
    } catch {
      return close("Couldn’t save setup. You may see it again when you open Lisani.");
    }
    close();
  }

  return (
    <div className="setup">
      <header data-tauri-drag-region="" className="toolbar" />
      <main>
        <div className="setup-body">
          <div className="welcome-art">
            <img src={logo} alt="" draggable={false} />
            <div>
              <StepTitle>Welcome to Lisani</StepTitle>
              <bdi lang="ar" dir="rtl" className="arabic-name">
                لساني
              </bdi>
            </div>
          </div>
          <div className="settings-group glass">
            <MicCheck settings={settings} update={update} micTest={micTest} />
            <Language english={settings.english} change={(english) => update({ english })} />
            {settings.english ? <EnglishModel compact /> : <EnglishDownloadNotice />}
          </div>
          <div className="settings-group glass">
            <details
              className="setup-option"
              onToggle={(event) => setCoaching(event.currentTarget.open)}
            >
              <summary>
                OpenAI coaching
                <ChevronRight />
              </summary>
              {coaching && <OpenAISettings />}
            </details>
          </div>
          {warning && <p role="alert">{warning}</p>}
        </div>
      </main>
      <footer className="actions setup-actions">
        <button type="button" className="primary" onClick={finish}>
          Finish setup
          <Check />
        </button>
      </footer>
    </div>
  );
}
