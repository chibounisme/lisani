import { ArrowRight, Settings } from "lucide-react";
import { type ReactNode, type Ref, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { rehearsal } from "../i18n/messages";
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

export function SceneField({ scene, change, ref }: Fields & { ref?: Ref<HTMLTextAreaElement> }) {
  if (change)
    return (
      <textarea
        ref={ref}
        aria-label={rehearsal.question}
        dir="auto"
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
          <dt>Listener</dt>
          <dd dir="auto">{scene.listener}</dd>
          <dt>Your goal</dt>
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
                {partner.setup ? "OpenAI settings" : "Set up AI partner"}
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
              {change ? "Start rehearsing" : "Start conversation"} <ArrowRight />
            </button>
          </div>
          {panel === "microphone" && (
            <SetupPanel title="Set up your microphone" close={close}>
              <MicrophoneSetup
                access={access}
                select={selectDevice}
                onContinue={close}
                onCancel={close}
              />
            </SetupPanel>
          )}
        </div>
        {secret && <p role="alert">Remove API keys from the scene before starting.</p>}
        {partner.online && partner.checkingEnglish && (
          <p role="status">Checking speech recognition…</p>
        )}
        {!partner.online && <p role="status">Reconnect to start the conversation.</p>}
      </div>
      {children}
    </>
  );
}
