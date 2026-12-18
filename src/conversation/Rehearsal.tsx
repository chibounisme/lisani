import { ArrowRight, Settings, UserRound } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { changeView } from "../ui/changeView";
import { MicrophoneSetup, useMicrophoneSetup } from "../ui/MicrophoneSetup";
import { containsKey, type Scene, type Setup } from "./api";
import { PartnerPage } from "./PartnerPage";
import type { Options } from "./partners";
import { SetupPanel } from "./SetupPanel";
import { situationLimit } from "./scenes";
import { type Selection, usePartnerSetup } from "./usePartnerSetup";

type Fields = { scene: Scene; change: (scene: Scene) => void };

export function ListenerAndGoal({ scene, change }: Fields) {
  return (
    <>
      <label className="field">
        <bdi>Who’s listening?</bdi>
        <input
          dir="auto"
          type="text"
          placeholder="My manager"
          maxLength={80}
          value={scene.listener}
          onChange={(e) => change({ ...scene, listener: e.target.value })}
        />
      </label>
      <label className="field">
        Your goal
        <input
          dir="auto"
          type="text"
          placeholder="Agree on a new deadline"
          maxLength={180}
          value={scene.goal}
          onChange={(e) => change({ ...scene, goal: e.target.value })}
        />
      </label>
    </>
  );
}

export function SceneSummary({ scene }: { scene: Scene }) {
  return (
    <div className="scene-summary">
      <p dir="auto">{scene.situation}</p>
      <dl className="conversation-scene">
        <dt>Listener</dt>
        <dd dir="auto">{scene.listener}</dd>
        <dt>Your goal</dt>
        <dd dir="auto">{scene.goal}</dd>
      </dl>
    </div>
  );
}

type Props = {
  intro?: ReactNode;
  children?: ReactNode;
  device: string | null;
  selectDevice: (device: string | null) => void;
  settings: Selection;
  update?: Options["update"];
  openPartner?: () => void;
  scene: Scene;
  change?: Fields["change"];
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
  const [panel, show] = useState<"partner" | "details" | "microphone" | null>(null);
  const access = useMicrophoneSetup(device, partner.ready || panel === "microphone");
  const checking = partner.ready && access.checking;
  const startButton = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const partnerButton = useRef<HTMLButtonElement>(null);
  const detailsButton = useRef<HTMLButtonElement>(null);
  const panelId = useId();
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
    const opener = panel === "microphone" ? startButton : detailsButton;
    opener.current?.focus();
  }
  const secret = Object.values(scene).some(containsKey);
  const details = !!(scene.listener.trim() || scene.goal.trim());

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
          {change ? (
            <textarea
              ref={field}
              aria-label="What do you want to say?"
              dir="auto"
              rows={2}
              maxLength={situationLimit}
              required
              value={scene.situation}
              placeholder="Describe the conversation you want to practise…"
              onChange={(event) => change({ ...scene, situation: event.target.value })}
            />
          ) : (
            <SceneSummary scene={scene} />
          )}
          <div className="bar">
            <button type="button" ref={partnerButton} className="quiet" onClick={configure}>
              <Settings />
              {partner.setup ? "OpenAI settings" : "Set up AI partner"}
            </button>
            {change && (
              <button
                type="button"
                ref={detailsButton}
                className={details ? "quiet scene-details filled" : "quiet scene-details"}
                aria-expanded={panel === "details"}
                aria-controls={panel === "details" ? panelId : undefined}
                onClick={() => show(panel === "details" ? null : "details")}
              >
                <UserRound /> Listener and goal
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
            <SetupPanel id={panelId} title="Set up your microphone" showTitle close={close}>
              <MicrophoneSetup
                access={access}
                select={selectDevice}
                onContinue={close}
                onCancel={close}
              />
            </SetupPanel>
          )}
          {panel === "details" && change && (
            <SetupPanel id={panelId} title="Listener and goal" close={close}>
              <div className="listener-fields">
                <ListenerAndGoal scene={scene} change={change} />
              </div>
              {(containsKey(scene.listener) || containsKey(scene.goal)) && (
                <p role="alert">Remove API keys from these details.</p>
              )}
              <div className="actions mt-3 justify-center">
                <button type="button" className="secondary" onClick={close}>
                  Done
                </button>
              </div>
            </SetupPanel>
          )}
        </div>
        {secret && panel !== "details" && (
          <p role="alert">Remove API keys from the scene before starting.</p>
        )}
        {partner.online && partner.checkingEnglish && (
          <p role="status">Checking speech recognition…</p>
        )}
        {!partner.online && <p role="status">Reconnect to start the conversation.</p>}
      </div>
      {children}
    </>
  );
}
