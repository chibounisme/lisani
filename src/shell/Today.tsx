import { Check, WifiOff } from "lucide-react";
import { useState } from "react";
import { choices, type Scenario } from "../conversation/scenarios";
import { YourSituation } from "../conversation/YourSituation";
import { situation } from "../i18n/conversation";
import { practice } from "../i18n/practice";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { astra, type Launch, type Reviewer } from "../records/call";
import { Button } from "../ui/Button";
import { changeView } from "../ui/changeView";
import { PageHeader } from "../ui/PageHeader";

type Props = {
  selected: Scenario;
  inform?: Reviewer;
  change: (scenario: Scenario) => void;
  start: (launch?: Launch) => void;
};

export function Today({ selected, change, start, inform }: Props) {
  const { language, rehearsal } = useI18n();
  const copy = practice[language];
  const [custom, choose] = useState(false);
  return (
    <div className="today">
      {custom ? (
        <YourSituation start={start} back={() => changeView(() => choose(false), focusScenario)} />
      ) : (
        <form
          className="practice-list"
          onSubmit={(event) => {
            event.preventDefault();
            start();
          }}
        >
          <PageHeader title={rehearsal.question} />
          <fieldset className="scenarios surface" aria-label={rehearsal.question}>
            {choices.map((scenario) => {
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
          <div className="practice-actions">
            <Button variant="link" onClick={() => choose(true)}>
              {situation[language].choose}
            </Button>
            <Button variant="primary" type="submit">
              {rehearsal.start}
            </Button>
          </div>
        </form>
      )}
      {inform && (
        <p className="hint">
          {inform === astra ? copy.firstAudio : copy.firstText} {copy.firstLocal}
        </p>
      )}
    </div>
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
  const custom = document.querySelector<HTMLInputElement>(".personal-situation input");
  if (custom) return custom.focus();
  const options = document.querySelector<HTMLFieldSetElement>(".scenarios");
  const selected = options?.querySelector<HTMLInputElement>("input:checked");
  (selected ?? options?.querySelector("input"))?.focus();
}
