import { invoke } from "@tauri-apps/api/core";
import { ArrowLeft, Mic, MicOff } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import type { Options } from "../conversation/partners";
import { usePartnerSetup } from "../conversation/usePartnerSetup";
import { callMessages } from "../i18n/conversation";
import { errorValue } from "../i18n/errors";
import { onboarding, recording } from "../i18n/setup";
import { useI18n } from "../i18n/useI18n";
import { Waves } from "../shell/Waves";
import { Button } from "../ui/Button";
import { changeView } from "../ui/changeView";
import { LanguagePicker } from "../ui/LanguagePicker";
import { MicrophoneSetup } from "../ui/MicrophoneSetup";
import { Notices, useNotice } from "../ui/Notices";
import { PageHeader } from "../ui/PageHeader";
import { useEscape } from "../ui/useEscape";
import { WindowDrag } from "../ui/WindowDrag";
import { KeySetup } from "./KeySetup";
import { useSetupInput } from "./useSetupInput";
import { Welcome } from "./Welcome";

const previous = { key: "welcome", mic: "key" } as const;
type Step = "welcome" | keyof typeof previous;
type Props = Options & {
  finish: () => void | Promise<void>;
};

export function Onboarding({ settings, update, finish }: Props) {
  const { language, explain } = useI18n();
  const copy = onboarding[language];
  const notify = useNotice();
  const [step, setStep] = useState<Step>("welcome");
  const welcome = step === "welcome";
  const canGoBack = step !== "welcome";

  const partner = usePartnerSetup(settings, update);
  const mic = useSetupInput(settings.device, step === "mic");
  const [saving, setSaving] = useState(false);
  const [error, report] = useState("");
  const canFinish = step === "mic" && partner.connected && mic.ready && !saving;
  const visit = (to: Step) => changeView(() => setStep(to));

  function back() {
    if (!canGoBack) return;
    report("");
    notify({ id: "key", message: "" });
    mic.cancel();
    visit(previous[step]);
  }
  useEscape(canGoBack && !saving, back);

  async function complete() {
    if (!canFinish || !partner.setup) return;
    report("");
    setSaving(true);
    try {
      await invoke("finish_onboarding", { revision: partner.setup.revision });
      notify({ id: "key", message: "" });
      await finish();
    } catch (cause) {
      report(errorValue(cause));
    } finally {
      setSaving(false);
    }
  }

  const finishReady = useEffectEvent(complete);
  useEffect(() => {
    if (canFinish && !error) void finishReady();
  }, [canFinish, error]);

  return (
    <div className="shell onboarding" data-opening={welcome || undefined}>
      <Waves still={!welcome && step !== "mic"} />
      <WindowDrag />
      <main className="content" data-page="onboarding">
        {!welcome && <LanguagePicker compact change={(appLanguage) => update({ appLanguage })} />}
        {canGoBack && (
          <Button
            variant="link"
            className="intro-back"
            disabled={saving}
            onClick={back}
            aria-keyshortcuts="Escape"
          >
            <ArrowLeft /> {copy.back}
          </Button>
        )}
        <div className="intro-body" key={step}>
          <div className="page intro-step">
            {welcome && (
              <Welcome next={() => visit("key")}>
                <LanguagePicker compact change={(appLanguage) => update({ appLanguage })} />
              </Welcome>
            )}
            {step === "key" && (
              <>
                <PageHeader step title={callMessages[language].connect(partner.provider.name)} />
                <KeySetup
                  next={() => {
                    partner.setPartner({ provider: partner.provider.id });
                    visit("mic");
                  }}
                />
              </>
            )}
            {step === "mic" && !mic.access.checking && !mic.ready && !saving && (
              <>
                {mic.access.status === "denied" ? <MicOff /> : <Mic />}
                <PageHeader
                  step
                  title={
                    mic.access.status === "denied"
                      ? copy.denied
                      : mic.access.allowed
                        ? copy.check
                        : copy.microphone
                  }
                />
                {mic.access.status === "prompt" && <p>{copy.permission}</p>}
                <div className="intro-form">
                  <MicrophoneSetup
                    access={mic.access}
                    select={(device) => update({ device })}
                    verification={mic.verification}
                  />
                  {mic.error && <p role="alert">{explain(mic.error)}</p>}
                </div>
              </>
            )}
            {step === "mic" &&
              (mic.access.checking || mic.ready || saving) &&
              (error ? (
                <>
                  <p role="alert">{explain(error)}</p>
                  <Button variant="primary" disabled={!canFinish} onClick={complete}>
                    {recording[language].tryAgain}
                  </Button>
                </>
              ) : (
                <p role="status">{recording[language].checkingAccess}</p>
              ))}
          </div>
        </div>
      </main>
      <Notices />
    </div>
  );
}
