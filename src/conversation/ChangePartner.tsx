import { useState } from "react";
import { containsKey, type Scene, type Setup } from "./api";
import { PartnerPage } from "./PartnerPage";
import { ListenerAndGoal, SceneSummary } from "./Rehearsal";
import { situationLimit } from "./scenes";
import { type Selection, usePartnerSetup } from "./usePartnerSetup";

type Props = {
  settings: Selection;
  scene: Scene;
  personal: boolean;
  close: () => void;
  restart: (config: Setup, scene: Scene, selection: Selection) => void;
};

export function ChangePartner({ personal, scene: original, settings, restart, close }: Props) {
  const [scene, change] = useState(original);
  const partner = usePartnerSetup(settings);
  const secret = Object.values(scene).some(containsKey);
  const { setup } = partner;
  return (
    <main className="page">
      <PartnerPage
        partner={partner}
        close={close}
        restart={{
          disabled: secret || !partner.ready || !scene.situation.trim(),
          start: () => setup && restart(setup, scene, partner.selection),
        }}
      >
        <details className="partner-options mt-2">
          <summary>Review scene</summary>
          {personal ? (
            <>
              <label className="field">
                What do you want to say?
                <textarea
                  dir="auto"
                  rows={3}
                  value={scene.situation}
                  maxLength={situationLimit}
                  onChange={(e) => change({ ...scene, situation: e.target.value })}
                />
              </label>
              <ListenerAndGoal scene={scene} change={change} />
            </>
          ) : (
            <SceneSummary scene={scene} />
          )}
        </details>
        {secret && <p role="alert">Remove API keys from the scene before starting.</p>}
        <p className="hint mt-2">
          Starting ends this conversation. Only the scene is shared again. Your answers stay in
          Review.
        </p>
      </PartnerPage>
    </main>
  );
}
