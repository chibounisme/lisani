import { useState } from "react";
import { callMessages } from "../i18n/conversation";
import { useI18n } from "../i18n/useI18n";
import { containsKey, type Scene, type Setup } from "./api";
import { PartnerPage } from "./PartnerPage";
import { SceneField } from "./Rehearsal";
import { type Selection, usePartnerSetup } from "./usePartnerSetup";

type Props = {
  settings: Selection;
  scene: Scene;
  personal: boolean;
  close: () => void;
  restart: (config: Setup, scene: Scene, selection: Selection) => void;
};

export function ChangePartner({ personal, scene: original, settings, restart, close }: Props) {
  const { language } = useI18n();
  const copy = callMessages[language];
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
          <summary>{copy.reviewScene}</summary>
          <SceneField scene={scene} change={personal ? change : undefined} />
        </details>
        {secret && <p role="alert">{copy.secret}</p>}
        <p className="hint mt-2">{copy.restart}</p>
      </PartnerPage>
    </main>
  );
}
