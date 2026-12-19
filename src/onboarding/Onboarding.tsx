import { invoke } from "@tauri-apps/api/core";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useState } from "react";
import { containsKey } from "../conversation/api";
import type { Options } from "../conversation/partners";
import { situationLimit } from "../conversation/scenes";
import { usePartnerSetup } from "../conversation/usePartnerSetup";
import { callMessages } from "../i18n/conversation";
import { onboarding } from "../i18n/Onboarding";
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
import { useSetupInput } from "./useSetupInput";
import { type Profile, ProfileForm, Welcome } from "./Welcome";

const previous = { key: "profile", mic: "key" } as const;
type Step = "profile" | "welcome" | keyof typeof previous;
type Props = Options & {
  finish: (situation: string) => void | Promise<void>;
};

export function Onboarding({ settings, update, finish }: Props) {
  const { language, explain, fieldDirection } = useI18n();
  const copy = onboarding[language];
  const notify = useNotice();
  const [step, setStep] = useState<Step>("welcome");
  const welcome = step === "welcome";
  const canGoBack = step === "key" || step === "mic";
  const [profile, setProfile] = useState<Profile>({ name: "", gender: "" });
  const [situation, setSituation] = useState("");
  const secret = containsKey(situation);
  const partner = usePartnerSetup(settings, update);
  const mic = useSetupInput(settings.device, step === "mic");
  const [saving, setSaving] = useState(false);
  const [error, report] = useState("");
  const canFinish = partner.connected && mic.ready && !secret && !saving;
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
        profile: { name: profile.name.trim(), gender: profile.gender },
      });
      notify({ id: "key", message: "" });
      await finish(situation);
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
        <LanguagePicker compact change={(appLanguage) => update({ appLanguage })} />
        {canGoBack && (
          <button
            type="button"
            className="quiet intro-back"
            disabled={saving}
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
                  next={() => {
                    partner.setPartner({ provider: "openai" });
                    visit("mic");
                  }}
                />
              </>
            )}
            {step === "mic" && (
              <>
                <PageHeader step title={copy.question} />
                <div className="intro-form intro-draft">
                  <textarea
                    className="intro-field"
                    rows={2}
                    aria-label={copy.question}
                    placeholder={copy.hint}
                    maxLength={situationLimit}
                    autoComplete="off"
                    dir={fieldDirection(situation)}
                    readOnly={saving}
                    value={situation}
                    onChange={(event) => setSituation(event.target.value)}
                  />
                  {secret && <p role="alert">{callMessages[language].secret}</p>}
                  <MicrophoneSetup
                    access={mic.access}
                    select={(device) => update({ device })}
                    verification={mic.verification}
                  ></MicrophoneSetup>
                  {mic.ready && (
                    <button
                      type="button"
                      className="intro-next"
                      disabled={!canFinish}
                      onClick={complete}
                    >
                      {copy.finish} <ArrowRight />
                    </button>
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
