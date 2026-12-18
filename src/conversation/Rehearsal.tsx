import { ArrowRight, Settings } from "lucide-react";
import { type ReactNode, type Ref, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { callMessages } from "../i18n/conversation";
import { useI18n } from "../i18n/useI18n";
import { changeView } from "../ui/changeView";
import { MicrophoneSetup, useMicrophoneSetup } from "../ui/MicrophoneSetup";
import { containsKey, type Scene, type Setup } from "./api";
import { PartnerPage } from "./PartnerPage";
import type { Options } from "./partners";
import { SetupPanel } from "./SetupPanel";
import { situationLimit } from "./scenes";
import { type Selection, usePartnerSetup } from "./usePartnerSetup";

type Fields = {
  scene: Scene;
  change?: (scene: Scene) => void;
};

export function SceneField({
  scene: original,
  change,
  ref,
}: Fields & { ref?: Ref<HTMLTextAreaElement> }) {
  const { language, rehearsal, displayScene, fieldDirection } = useI18n();
  const copy = callMessages[language];
  const scene = displayScene(original);
  if (change)
    return (
      <textarea
        ref={ref}
        aria-label={rehearsal.question}
        dir={fieldDirection(scene.situation)}
        rows={2}
        maxLength={situationLimit}
        required
        value={scene.situation}
        placeholder={rehearsal.example}
        onChange={(event) => change({ situation: event.target.value })}
      />
    );
  return (
    <div className="scene-summary">
      <p dir="auto">{scene.situation}</p>
      {"goal" in scene && (
        <dl className="conversation-scene">
          <dt>{copy.listener}</dt>
          <dd dir="auto">{scene.listener}</dd>
          <dt>{copy.goal}</dt>
          <dd dir="auto">{scene.goal}</dd>
        </dl>
      )}
    </div>
  );
}

type Props = Fields & {
  intro?: ReactNode;
  children?: ReactNode;
  device: string | null;
  selectDevice: (device: string | null) => void;
  settings: Selection;
  update?: Options["update"];
  openPartner?: () => void;
  start: (setup: Setup, selection: Selection) => void;
};

export function Rehearsal({
  intro,
  children,
  scene,
  change,
  start,
  settings,
  update,
  openPartner,
  device,
  selectDevice,
}: Props) {
  const { language } = useI18n();
  const copy = callMessages[language];
  const partner = usePartnerSetup(settings, update);
  const [panel, show] = useState<"partner" | "microphone" | null>(null);
  const access = useMicrophoneSetup(device, partner.ready || panel === "microphone");
  const checking = partner.ready && access.checking;
  const startButton = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const partnerButton = useRef<HTMLButtonElement>(null);
  function configure() {
    if (openPartner) openPartner();
    else changeView(() => show("partner"));
  }

  function close() {
    if (panel === "partner") {
      changeView(
        () => show(null),
        () => partnerButton.current?.focus(),
      );
      return;
    }
    flushSync(() => show(null));
    startButton.current?.focus();
  }
  const secret = Object.values(scene).some(containsKey);

  function begin() {
    if (secret || !partner.online) return;
    if (!scene.situation.trim()) {
      field.current?.focus();
      return;
    }
    if (!partner.ready || !partner.setup) return configure();
    if (!access.ready) {
      show("microphone");
      return;
    }
    start(partner.setup, partner.selection);
  }

  if (panel === "partner") return <PartnerPage partner={partner} close={close} />;

  return (
    <>
      {intro}
      <div className="rehearsal">
        <div className="composer surface">
          <SceneField ref={field} scene={scene} change={change} />
          <div className="bar">
            {!openPartner && (
              <button type="button" ref={partnerButton} className="quiet" onClick={configure}>
                <Settings />
                {partner.setup ? copy.settings : copy.setUp}
              </button>
            )}
            <button
              ref={startButton}
              type="button"
              className="primary prominent"
              onClick={begin}
              disabled={
                panel === "microphone" ||
                secret ||
                !partner.online ||
                partner.checkingEnglish ||
                checking
              }
            >
              {change ? copy.rehearse : copy.start} <ArrowRight />
            </button>
          </div>
          {panel === "microphone" && (
            <SetupPanel title={copy.setupMic} close={close}>
              <MicrophoneSetup
                access={access}
                select={selectDevice}
                onContinue={close}
                onCancel={close}
              />
            </SetupPanel>
          )}
        </div>
        {secret && <p role="alert">{copy.secret}</p>}
        {partner.online && partner.checkingEnglish && <p role="status">{copy.checkingSpeech}</p>}
        {!partner.online && <p role="status">{copy.reconnectStart}</p>}
      </div>
      {children}
    </>
  );
}
