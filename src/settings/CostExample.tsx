import { Fragment, useState } from "react";
import { ProviderLink } from "../conversation/ProviderLink";
import { usage } from "../i18n/usage";
import { useI18n } from "../i18n/useI18n";
import { astra, luna, reviewerName } from "../records/call";
import example from "./costExample.json" with { type: "json" };

export function CostExample() {
  const { language } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <details className="cost-example" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{usage[language].example.title}</summary>
      {open && <Estimate />}
    </details>
  );
}

function Estimate() {
  const { language, format } = useI18n();
  const copy = usage[language].example;
  return (
    <>
      <p>{copy.duration(example.minutes)}</p>
      <dl>
        <dt>{copy.voice}</dt>
        <dd>
          <bdi>{format.dollars(example.voice)}</bdi>
        </dd>
        <dt>{copy.video}</dt>
        <dd>
          <bdi>{format.dollars(example.video)}</bdi>
        </dd>
        {([astra, luna] as const).map((model) => (
          <Fragment key={model}>
            <dt>
              {copy.review} <bdi>{reviewerName(model)}</bdi>
            </dt>
            <dd>
              <bdi>{format.dollars(model === astra ? example.astra : example.luna)}</bdi>
            </dd>
          </Fragment>
        ))}
      </dl>
      <p>{copy.estimates(example.textInput, example.textOutput)}</p>
      <ProviderLink page="openaiPricing">{copy.pricing}</ProviderLink>
    </>
  );
}
