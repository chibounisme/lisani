import { ArrowRight, ChevronDown } from "lucide-react";
import { useState } from "react";
import type { Preferences } from "../preferences";
import { Popover } from "../ui/Popover";
import { containsKey, type Scene, type Setup } from "./api";
import { PartnerPicker } from "./PartnerSettings";
import { providers } from "./partners";
import { ListenerAndGoal, SceneSummary } from "./Rehearsal";
import { situationLimit } from "./scenes";
import { usePartnerSetup } from "./usePartnerSetup";

type Selection = Pick<Preferences, "partner" | "voice">;
type Props = {
  settings: Preferences;
  scene: Scene;
  personal: boolean;
  restart: (config: Setup, scene: Scene, selection: Selection) => void;
};

export function ChangePartner({ disabled, ...props }: Props & { disabled: boolean }) {
  const [open, toggle] = useState(false);
  const provider = props.settings.partner.provider;
  const name = provider === "off" ? "Partner" : providers[provider];
  return (
    <Popover
      title="Change partner"
      label={`Change partner · ${name}`}
      className="quiet"
      trigger={
        <>
          <bdi>{name}</bdi>
          <ChevronDown />
        </>
      }
      disabled={disabled}
      open={open}
      toggle={toggle}
      closeLabel="Cancel"
    >
      <SwitchOptions {...props} />
    </Popover>
  );
}

function SwitchOptions({ personal, scene: original, settings, restart }: Props) {
  const [scene, change] = useState(original);
  const [selection, select] = useState({ partner: settings.partner, voice: settings.voice });
  const partner = usePartnerSetup(
    {
      settings: { ...settings, ...selection },
      update: (patch) => select((previous) => ({ ...previous, ...patch })),
    },
    true,
  );
  const secret = Object.values(scene).some(containsKey);
  const { setup } = partner;
  return (
    <>
      <PartnerPicker partner={partner} active />
      <details className="partner-options">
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
      <p className="hint">
        Starting ends this conversation. Only the scene is shared again. Your answers stay in
        Review.
      </p>
      <button
        type="button"
        className="primary"
        disabled={secret || !partner.ready || !scene.situation.trim()}
        onClick={() => setup && restart(setup, scene, selection)}
      >
        Start conversation <ArrowRight />
      </button>
    </>
  );
}
