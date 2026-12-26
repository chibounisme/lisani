import { invoke } from "@tauri-apps/api/core";
import { ArrowLeft, Mic, MicOff } from "lucide-react";
import { useState } from "react";
import type { Options } from "../conversation/partners";
import { usePartnerSetup } from "../conversation/usePartnerSetup";
import { callMessages } from "../i18n/conversation";
import { onboarding } from "../i18n/Onboarding";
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
import { ProfileForm, Welcome } from "./Welcome";

const previous = { profile: "welcome", key: "profile", mic: "key" } as const;
type Step = "profile" | "welcome" | keyof typeof previous;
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
  const [name, setName] = useState("");

  const partner = usePartnerSetup(settings, update);
  const mic = useSetupInput(settings.device, step === "mic");
  const [saving, setSaving] = useState(false);
  const [error, report] = useState("");
  const canFinish = partner.connected && mic.ready && !saving;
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
    if (!canFinish || !partner.setup || step !== "mic") return;
    report("");
    setSaving(true);
    try {
      await invoke("finish_onboarding", {
        revision: partner.setup.revision,
        profile: { name: name.trim() },
      });
      notify({ id: "key", message: "" });
      await finish();
    } catch (cause) {
      report(explain(cause));
    } finally {
      setSaving(false);
    }
  }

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
              <Welcome next={() => visit("profile")}>
                <LanguagePicker compact change={(appLanguage) => update({ appLanguage })} />
              </Welcome>
            )}
            {step === "profile" && (
              <ProfileForm name={name} change={setName} next={() => visit("key")} />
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
            {step === "mic" && (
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
                  {mic.ready && (
                    <Button variant="primary" disabled={!canFinish} onClick={complete}>
                      {copy.finish}
                    </Button>
                  )}
                  {mic.error && <p role="alert">{explain(mic.error)}</p>}
                  {error && <p role="alert">{error}</p>}
                </div>
              </>
            )}
          </div>
        </div>
      </main>
      <Notices />
    </div>
  );
}
