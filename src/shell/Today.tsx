import { Phone } from "lucide-react";
import type { Scene, Setup } from "../conversation/api";
import type { Options } from "../conversation/partners";
import { Rehearsal } from "../conversation/Rehearsal";
import { call, type Scenario } from "../conversation/scenes";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { PageHeader } from "../ui/PageHeader";

type Props = Options & {
  openPartner: () => void;
  scene: Scene;
  change: (scene: Scene) => void;
  rehearse: (setup: Setup) => void;
  start: (exercise: Scenario) => void;
};

export function Today({ start, rehearse, ...props }: Props) {
  const { rehearsal, sceneTitle } = useI18n();
  return (
    <div className="today">
      <PageHeader title={rehearsal.question} />
      <Rehearsal
        {...props}
        start={rehearse}
        device={props.settings.device}
        selectDevice={(device) => props.update({ device })}
      />
      <div className="shortcuts-row">
        <button type="button" className="shortcut" onClick={() => start(call)}>
          <Phone /> {sceneTitle(call.id)}
        </button>
      </div>
    </div>
  );
}

export function Offline() {
  const copy = shell[useI18n().language];
  return (
    <div className="today">
      <PageHeader title={copy.offline} />
      <p>{copy.reconnect}</p>
      <p>{copy.available}</p>
    </div>
  );
}
