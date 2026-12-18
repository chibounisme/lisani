import type { Scene, Setup } from "../conversation/api";
import type { Options } from "../conversation/partners";
import { Rehearsal } from "../conversation/Rehearsal";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { PageHeader } from "../ui/PageHeader";

type Props = Options & {
  openPartner: () => void;
  scene: Scene;
  change: (scene: Scene) => void;
  start: (setup: Setup) => void;
};

export function Today(props: Props) {
  const { rehearsal } = useI18n();
  return (
    <div className="today">
      <PageHeader title={rehearsal.question} />
      <Rehearsal
        {...props}
        device={props.settings.device}
        selectDevice={(device) => props.update({ device })}
      />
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
