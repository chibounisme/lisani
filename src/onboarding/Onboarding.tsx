import { invoke } from "@tauri-apps/api/core";
import { ArrowLeft, Phone } from "lucide-react";
import { useState } from "react";
import type { Setup } from "../conversation/api";
import { Choice } from "../conversation/PartnerOptions";
import { SpeechPermission } from "../conversation/PartnerSettings";
import { models, names, type Options, usesTranscript } from "../conversation/partners";
import { usePartnerSetup } from "../conversation/usePartnerSetup";
import { onboarding } from "../i18n/Onboarding";
import { recording } from "../i18n/Recording";
import { useI18n } from "../i18n/useI18n";
import { Waves } from "../shell/Waves";
import { changeView } from "../ui/changeView";
import { LanguagePicker } from "../ui/LanguagePicker";
import { MicrophoneSetup } from "../ui/MicrophoneSetup";
import { Notices, useNotice } from "../ui/Notices";
import { PageHeader } from "../ui/PageHeader";
import { useEscape } from "../ui/useEscape";
import { WindowDrag } from "../ui/WindowDrag";
import { KeySetup } from "./KeySetup";
import { useCallInput } from "./useCallInput";
import { type Profile, ProfileForm, Welcome } from "./Welcome";

const previous = { key: "profile", mic: "key" } as const;
type Step = "profile" | "welcome" | keyof typeof previous;
type Props = Options & {
  finish: () => void | Promise<void>;
  start: (setup: Setup) => Promise<void>;
};

export function Onboarding({ settings, update, finish, start }: Props) {
  const { language, explain } = useI18n();
  const copy = onboarding[language];
  const notify = useNotice();
  const [step, setStep] = useState<Step>("welcome");
  const welcome = step === "welcome";
  const canGoBack = step === "key" || step === "mic";
  const [profile, setProfile] = useState<Profile>({ name: "", gender: "" });
  const partner = usePartnerSetup(settings, update);
  const model = settings.partner.openai;
  const needsSpeech = usesTranscript(model);
  const speechReady = !needsSpeech || partner.speech.status === "ready";
  const mic = useCallInput(settings.device, step === "mic");
  const [starting, setStarting] = useState(false);
  const [error, report] = useState("");
  const busy = starting || mic.verification.busy;
  const canFinish = partner.connected && mic.ready && speechReady && !busy;
  const visit = (to: Step) => changeView(() => setStep(to));

  function back() {
    if (!canGoBack) return;
    report("");
    notify({ id: "key", message: "" });
    mic.cancel();
    visit(previous[step]);
  }
  useEscape(canGoBack && !starting, back);

  async function complete(call: boolean) {
    if (!canFinish || !partner.setup || step !== "mic") return;
    report("");
    if (call) {
      if (!partner.ready) return;
      const verified = await mic.verify();
      if (!verified || !navigator.onLine) return;
    }
    setStarting(true);
    try {
      await invoke("finish_onboarding", {
        revision: partner.setup.revision,
        profile: { name: profile.name.trim(), gender: profile.gender },
      });
      notify({ id: "key", message: "" });
      if (call) await start(partner.setup);
      else await finish();
    } catch (cause) {
      report(explain(cause));
    } finally {
      setStarting(false);
    }
  }

  return (
    <div className="shell onboarding" data-opening={welcome || undefined}>
      <Waves still={!welcome && step !== "mic"} />
      <WindowDrag />
      <main className="content" data-page="onboarding">
        <LanguagePicker compact change={(appLanguage) => update({ appLanguage })} />
        {canGoBack && (
          <button
            type="button"
            className="quiet intro-back"
            disabled={starting}
            onClick={back}
            aria-keyshortcuts="Escape"
          >
            <ArrowLeft /> {copy.back}
          </button>
        )}
        <div className="intro-body" key={step}>
          <div className="page intro-step">
            {welcome && <Welcome next={() => visit("profile")} />}
            {step === "profile" && (
              <ProfileForm profile={profile} change={setProfile} next={() => visit("key")} />
            )}
            {step === "key" && (
              <>
                <PageHeader step title={copy.openai} />
                <KeySetup
                  model={model}
                  next={() => {
                    partner.setPartner({ provider: "openai" });
                    visit("mic");
                  }}
                />
              </>
            )}
            {step === "mic" && (
              <>
                <PageHeader step title={copy.ready(profile.name.trim())} subtitle={copy.intro} />
                <div className="intro-form intro-call">
                  <MicrophoneSetup
                    access={mic.access}
                    select={(device) => update({ device })}
                    verification={mic.verification}
                  >
                    {needsSpeech && <SpeechPermission speech={partner.speech} />}
                    {needsSpeech &&
                      (partner.speech.status === "unavailable" ||
                        partner.speech.status === "denied") && (
                        <Choice
                          label={copy.model}
                          options={models}
                          current={model}
                          name={(id) => names[id]}
                          change={(openai) => {
                            partner.setPartner({ openai });
                            // Confirm the new sharing terms before using a voice model.
                            back();
                          }}
                        />
                      )}
                  </MicrophoneSetup>
                  {mic.ready && (
                    <>
                      <p className="hint" role="status">
                        {partner.online ? copy.charges : copy.reconnect}
                      </p>
                      <div className="bar">
                        <button
                          type="button"
                          className="quiet"
                          disabled={!canFinish}
                          onClick={() => complete(false)}
                        >
                          {copy.finish}
                        </button>
                        <button
                          type="button"
                          className="intro-next"
                          disabled={!canFinish || !partner.ready}
                          onClick={() => complete(true)}
                        >
                          <Phone />{" "}
                          {mic.verification.busy ? recording[language].checking : copy.start}
                        </button>
                      </div>
                    </>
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
