import { ArrowRight, UserRound } from "lucide-react";
import { useRef, useState } from "react";
import { Popover } from "../ui/Popover";
import { containsKey, type Scene, type Setup } from "./api";
import { PartnerButton } from "./PartnerButton";
import type { Options } from "./partners";
import { situationLimit } from "./scenes";
import { usePartnerSetup } from "./usePartnerSetup";

type Fields = { scene: Scene; change: (scene: Scene) => void };

export function ListenerAndGoal({ scene, change }: Fields) {
  return (
    <>
      <label className="field">
        Who’s listening?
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
  scene: Scene;
  change?: Fields["change"];
  start: (setup: Setup) => void;
  temporary?: boolean;
};

export function Rehearsal({ scene, change, start, temporary, ...options }: Props) {
  const partner = usePartnerSetup(options, temporary);
  const [panel, show] = useState<"partner" | "details" | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const secret = Object.values(scene).some(containsKey);
  const details = !!(scene.listener.trim() || scene.goal.trim());

  function begin() {
    if (secret || !partner.online) return;
    if (!scene.situation.trim()) {
      field.current?.focus();
      return;
    }
    if (!partner.ready || !partner.setup) {
      show("partner");
      return;
    }
    start(partner.setup);
  }

  return (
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
          <PartnerButton
            partner={partner}
            open={panel === "partner"}
            toggle={(open) => show(open ? "partner" : null)}
          />
          {change && (
            <Popover
              className={details ? "quiet scene-details filled" : "quiet scene-details"}
              title="Listener and goal"
              open={panel === "details"}
              toggle={(open) => show(open ? "details" : null)}
              trigger={
                <>
                  <UserRound />
                  Listener and goal
                </>
              }
            >
              <ListenerAndGoal scene={scene} change={change} />
              {(containsKey(scene.listener) || containsKey(scene.goal)) && (
                <p role="alert">Remove API keys from these details.</p>
              )}
            </Popover>
          )}
          <button
            type="button"
            className="primary prominent"
            onClick={begin}
            disabled={secret || !partner.online}
          >
            {change ? "Start rehearsing" : "Start conversation"} <ArrowRight />
          </button>
        </div>
      </div>
      {secret && panel !== "details" && (
        <p role="alert">Remove API keys from the scene before starting.</p>
      )}
      {!partner.online && <p role="status">Reconnect to start the conversation.</p>}
    </div>
  );
}
