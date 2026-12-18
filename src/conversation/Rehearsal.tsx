import { ArrowRight, Settings, UserRound } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { changeView } from "../ui/changeView";
import { containsKey, type Scene, type Setup } from "./api";
import { PartnerPage } from "./PartnerPage";
import { GeminiConsent } from "./PartnerSettings";
import { type Options, providers } from "./partners";
import { SetupPanel } from "./SetupPanel";
import { situationLimit } from "./scenes";
import { usePartnerSetup } from "./usePartnerSetup";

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

type Props = Options & {
  intro?: ReactNode;
  children?: ReactNode;
  openPartner?: () => void;
  scene: Scene;
  change?: Fields["change"];
  start: (setup: Setup) => void;
  temporary?: boolean;
};

export function Rehearsal({
  intro,
  children,
  scene,
  change,
  start,
  openPartner,
  temporary,
  ...options
}: Props) {
  const partner = usePartnerSetup(options, temporary);
  const [panel, show] = useState<"partner" | "details" | null>(null);
  const consent = openPartner && partner.provider === "gemini" && partner.connected;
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
    detailsButton.current?.focus();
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
    start(partner.setup);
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
              {partner.provider === "off"
                ? "Set up AI partner"
                : `${providers[partner.provider]} settings`}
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
              type="button"
              className="primary prominent"
              onClick={begin}
              disabled={secret || !partner.online || (consent && !partner.ready)}
            >
              {change ? "Start rehearsing" : "Start conversation"} <ArrowRight />
            </button>
          </div>
          {panel === "details" && change && (
            <SetupPanel id={panelId} title="Listener and goal" close={close}>
              <div className="listener-fields">
                <ListenerAndGoal scene={scene} change={change} />
              </div>
              {(containsKey(scene.listener) || containsKey(scene.goal)) && (
                <p role="alert">Remove API keys from these details.</p>
              )}
            </SetupPanel>
          )}
        </div>
        {secret && panel !== "details" && (
          <p role="alert">Remove API keys from the scene before starting.</p>
        )}
        {consent && (
          <div className="partner-settings text-start">
            <GeminiConsent partner={partner} />
          </div>
        )}
        {!partner.online && <p role="status">Reconnect to start the conversation.</p>}
      </div>
      {children}
    </>
  );
}
