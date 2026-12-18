import { ArrowLeft, Phone } from "lucide-react";
import { useState } from "react";
import type { Scene, Setup } from "../conversation/api";
import { names, type Options, usesText } from "../conversation/partners";
import { usePartnerSetup } from "../conversation/usePartnerSetup";
import { EnglishModel } from "../settings/EnglishModel";
import { useEnglishDownload } from "../settings/englishDownload";
import { Waves } from "../shell/Waves";
import { changeView } from "../ui/changeView";
import { MicrophoneSetup } from "../ui/MicrophoneSetup";
import { PageHeader } from "../ui/PageHeader";
import { useEscape } from "../ui/useEscape";
import { WindowDrag } from "../ui/WindowDrag";
import { KeySetup } from "./KeySetup";
import { PhraseWheel } from "./PhraseWheel";
import { sampleScene, samples } from "./samples";
import { useCallInput } from "./useCallInput";

type Step = "key" | "mic" | "choose";
type Props = Options & { leave: () => void; start: (setup: Setup, scene: Scene) => Promise<void> };

export function Onboarding({ settings, update, leave, start }: Props) {
  const [step, setStep] = useState<Step>("key");
  const partner = usePartnerSetup({ settings, update });
  const model = settings.partner.openai;
  const needsSpeech = usesText(model);
  const english = useEnglishDownload();
  const speechReady = !needsSpeech || english.status === "installed";
  const mic = useCallInput(settings.device, step !== "key");
  const [sample, choose] = useState(samples[0]);
  const [goal, select] = useState(sample.goals[0]);
  const scene = sampleScene(sample, goal);
  const [starting, setStarting] = useState(false);
  const busy = starting || mic.verification.busy;
  const ready = partner.provider === "openai" && partner.ready && speechReady && mic.ready && !busy;
  const visit = (to: Step) => changeView(() => setStep(to));

  function skip() {
    mic.cancel();
    leave();
  }
  function back() {
    if (step === "key") return skip();
    mic.cancel();
    visit(step === "choose" ? "mic" : "key");
  }
  useEscape(!starting, back);

  async function begin() {
    if (!ready || !partner.setup) return;
    const verified = await mic.verify();
    if (verified === false) visit("mic");
    if (!verified || !navigator.onLine) return;
    setStarting(true);
    try {
      await start(partner.setup, scene);
    } finally {
      setStarting(false);
    }
  }

  return (
    <div className="shell onboarding">
      {settings.waves && <Waves still={step !== "choose"} />}
      <WindowDrag />
      <main className="content" data-page="onboarding" key={step}>
        <div className="intro-body">
          <div className="page intro-step">
            {step === "key" && (
              <>
                <PageHeader step title="Set up OpenAI" />
                <KeySetup
                  model={model}
                  next={() => {
                    partner.choose("openai");
                    visit("mic");
                  }}
                />
              </>
            )}
            {step === "mic" && (
              <>
                <PageHeader step title="Set up your microphone" />
                <MicrophoneSetup
                  access={mic.access}
                  select={(device) => update({ device })}
                  verification={mic.verification}
                  onContinue={
                    mic.ready && speechReady && partner.connected
                      ? () => visit("choose")
                      : undefined
                  }
                >
                  {needsSpeech && <EnglishModel compact />}
                </MicrophoneSetup>
                {mic.error && <p role="alert">{mic.error}</p>}
              </>
            )}
            {step === "choose" && (
              <>
                <PageHeader step title="What would you like to practise?" />
                <p className="phrase-picker" dir="ltr">
                  I want to{" "}
                  <PhraseWheel
                    label="I want to"
                    disabled={busy}
                    choices={samples.map((item) => item.purpose)}
                    value={sample.purpose}
                    select={(index) => {
                      const item = samples[index];
                      if (!item) return;
                      choose(item);
                      select(item.goals[0]);
                    }}
                  />{" "}
                  so that I can{" "}
                  <PhraseWheel
                    label="so that I can"
                    disabled={busy}
                    choices={sample.goals}
                    value={goal}
                    select={(index) => select(sample.goals[index] ?? sample.goals[0])}
                  />
                  .
                </p>
                <output className="sr-only" aria-live="polite">
                  {scene.situation}
                </output>
                <p className="hint">Scroll or click the underlined words to change them.</p>
                <button
                  type="button"
                  className="primary prominent"
                  disabled={!ready}
                  onClick={begin}
                >
                  <Phone /> {busy ? "Checking microphone…" : "Start sample call"}
                </button>
                {!partner.online ? (
                  <p role="status">Reconnect to start your call.</p>
                ) : !mic.access.checking && (!mic.ready || !speechReady) ? (
                  <button type="button" className="link" onClick={back}>
                    Check permissions
                  </button>
                ) : (
                  <p className="intro-copy">Live with {names[model]} · OpenAI API charges apply</p>
                )}
              </>
            )}
          </div>
        </div>
        <div className="actions flex-none justify-center">
          {step !== "key" && (
            <button
              type="button"
              className="quiet"
              disabled={starting}
              onClick={back}
              aria-keyshortcuts="Escape"
            >
              <ArrowLeft /> Back
            </button>
          )}
          <button
            type="button"
            className="quiet"
            disabled={starting}
            onClick={skip}
            aria-keyshortcuts={step === "key" ? "Escape" : undefined}
          >
            Skip to Today
          </button>
        </div>
      </main>
    </div>
  );
}
