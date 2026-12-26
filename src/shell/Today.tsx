import { Check, WifiOff } from "lucide-react";
import { type Scenario, scenarios } from "../conversation/scenarios";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { Button } from "../ui/Button";
import { PageHeader } from "../ui/PageHeader";

type Props = {
  selected: Scenario | undefined;
  change: (scenario: Scenario) => void;
  start: () => void;
};

export function Today({ selected, change, start }: Props) {
  const { language, rehearsal } = useI18n();
  return (
    <form
      className="today"
      onSubmit={(event) => {
        event.preventDefault();
        if (selected) start();
      }}
    >
      <PageHeader title={rehearsal.question} />
      <fieldset className="scenarios surface" aria-label={rehearsal.question}>
        {scenarios.map((scenario) => {
          const { icon: Icon, scene } = scenario;
          return (
            <label key={scene.listener}>
              <input
                type="radio"
                name="scenario"
                checked={scenario === selected}
                onChange={() => change(scenario)}
              />
              <Icon />
              <span>{scenario[language]}</span>
              {scenario === selected && <Check className="selected" />}
            </label>
          );
        })}
      </fieldset>
      <Button variant="primary" type="submit" disabled={!selected}>
        {rehearsal.start}
      </Button>
    </form>
  );
}

export function Offline({ progress, breathe }: { progress: () => void; breathe: () => void }) {
  const copy = shell[useI18n().language];
  return (
    <div className="today">
      <WifiOff />
      <PageHeader title={copy.offline} />
      <p>{copy.reconnect}</p>
      <div className="actions">
        <Button onClick={progress}>{copy.viewProgress}</Button>
        <Button variant="primary" onClick={breathe}>
          {copy.tryBreath}
        </Button>
      </div>
    </div>
  );
}

export function focusScenario() {
  const options = document.querySelector<HTMLFieldSetElement>(".scenarios");
  const selected = options?.querySelector<HTMLInputElement>("input:checked");
  (selected ?? options?.querySelector("input"))?.focus();
}
