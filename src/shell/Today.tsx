import { Phone } from "lucide-react";
import type { Scene, Setup } from "../conversation/api";
import type { Options } from "../conversation/partners";
import { Rehearsal } from "../conversation/Rehearsal";
import { call, type Scenario } from "../conversation/scenes";
import { rehearsal } from "../i18n/messages";
import { PageHeader } from "../ui/PageHeader";

type Props = Options & {
  openPartner: () => void;
  scene: Scene;
  change: (scene: Scene) => void;
  rehearse: (setup: Setup) => void;
  start: (exercise: Scenario) => void;
};

export function Today({ start, rehearse, ...props }: Props) {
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
          <Phone /> {call.title}
        </button>
      </div>
    </div>
  );
}

export function Offline() {
  return (
    <div className="today">
      <PageHeader title="You’re offline" />
      <p>Reconnect to rehearse.</p>
      <p>Quick breath is still available.</p>
    </div>
  );
}
