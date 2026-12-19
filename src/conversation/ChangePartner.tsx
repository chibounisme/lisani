import { useState } from "react";
import { callMessages } from "../i18n/conversation";
import { useI18n } from "../i18n/useI18n";
import type { Scene, Setup } from "./api";
import { PartnerPage } from "./PartnerPage";
import { SceneFields } from "./SceneFields";
import { sceneIssue } from "./scenes";
import { type Selection, usePartnerSetup } from "./usePartnerSetup";

type Props = {
  settings: Selection;
  scene: Scene;
  close: () => void;
  restart: (config: Setup, scene: Scene, selection: Selection) => void;
};

export function ChangePartner({ scene: original, settings, restart, close }: Props) {
  const { language } = useI18n();
  const copy = callMessages[language];
  const [scene, change] = useState(original);
  const partner = usePartnerSetup(settings);
  const issue = sceneIssue(scene);
  const { setup } = partner;
  return (
    <main className="page">
      <PartnerPage
        partner={partner}
        close={close}
        restart={{
          disabled: !!issue || !partner.ready,
          start: () => !issue && setup && restart(setup, scene, partner.selection),
        }}
      >
        <details className="partner-options mt-2">
          <summary>{copy.reviewScene}</summary>
          <SceneFields scene={scene} change={change} />
        </details>
        <p className="hint mt-2">{copy.restart}</p>
      </PartnerPage>
    </main>
  );
}
